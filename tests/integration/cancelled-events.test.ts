/**
 * S5.34: cancelling an event with one switch, through the review, and what
 * visitors then get. Tier B: Payload on a throwaway DB, REST with real logins.
 * Each test uses its own events; dates in 2031 keep them off the real calendar.
 */
import { randomUUID } from 'node:crypto'
import type { Payload } from 'payload'
import { beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('next/headers', () => ({ draftMode: async () => ({ isEnabled: false }) }))

import { generateMetadata } from '@/app/(frontend)/events/[slug]/page'
import { GET as calendarFeed } from '@/app/(frontend)/events/calendar.ics/route'
import { loadReplacements, upcomingDates } from '@/lib/cancelledEvents'
import { heroContent } from '@/lib/heroContent'
import { findPublic } from '@/lib/publicData'
import { resetSearchIndex, search } from '@/lib/search'
import { generateDatesFor, SKIP_SERIES_DATES, syncSeriesDates } from '@/lib/seriesDates'
import { startPageEvents } from '@/lib/startPageEvents'
import type { Event, Series } from '@/payload-types'
import { EDITORIAL_SKIP } from '@/plugins/editorial/types'
import { aLogin, type Doc, rest } from '../helpers/cmsRest'
import { elementAt } from '../helpers/elementAt'
import { aNewDraft, anEntry } from '../helpers/entries'

const day = (d: string) => `${d}T12:00:00.000Z`
const TEXTS = {
  title: 'Kurbeln gegen die Kälte',
  subtitle: 'Strom aus Muskeln',
  category: 'FÜR ALLE · KOSTENLOS',
  description: 'Komm vorbei und kurbel mit.',
  signupUrl: 'https://tickets.makerspacebonn.de/msb/kurbeln-26/',
} satisfies Partial<Event>

let payload: Payload
let editor: string
let reviewer: string

const anEvent = (data: Partial<Event> = {}, options = {}) =>
  anEntry('events', { date: day('2031-03-04'), ...TEXTS, ...data }, options)
const online = async (id: number) =>
  (await findPublic({ collection: 'events', where: { id: { equals: id } }, depth: 0 })).docs[0] as Event
const change = (id: number, data: Partial<Event>) => rest(editor, 'PATCH', `/events/${id}`, data)
const submit = (id: number, data: Partial<Event>) => change(id, { ...data, _status: 'published' })
const approve = async (id: number) => {
  const { updatedAt } = await payload.findByID({ collection: 'events', id, draft: true, depth: 0 })
  const res = await rest(reviewer, 'POST', '/editorial/transition', {
    collection: 'events',
    id,
    action: 'approve',
    version: updatedAt,
  })
  expect(res.status).toBe(200)
}
/** This event's entry in the calendar feed, unfolded. */
const inFeed = async (id: number) => {
  const ics = (await (await calendarFeed()).text()).replace(/\r\n /g, '')
  return ics.split('BEGIN:VEVENT').find((e) => e.includes(`UID:event-${id}@`)) ?? ''
}

beforeAll(async () => {
  const { getPayloadClient } = await import('@/lib/getPayload')
  payload = await getPayloadClient()
  const all = ['create', 'read', 'update'].map((a) => `events:${a}`)
  editor = (await aLogin(payload, `cancel-editor-${randomUUID()}`, all)).token
  reviewer = (await aLogin(payload, `cancel-reviewer-${randomUUID()}`, [...all, 'editorial:review'])).token
})

describe('the switch', () => {
  it('goes through the review, changes no text, and undoes itself the same way', async () => {
    const replacement = await anEvent({ date: day('2031-03-11') })
    const id = await anEvent()
    const before = await online(id)

    expect((await submit(id, { cancelled: true, cancelReason: 'Krank.', replacement })).status).toBe(200)
    expect(await online(id)).toEqual(before) // waits for the review
    await approve(id)
    expect(await online(id)).toMatchObject({ ...TEXTS, cancelled: true, cancelReason: 'Krank.', replacement })

    await submit(id, { cancelled: false })
    expect((await online(id)).cancelled).toBe(true)
    await approve(id)
    expect(await online(id)).toMatchObject({ ...TEXTS, cancelled: false })
    expect((await loadReplacements([await online(id)])).size).toBe(0)
  })

  it('refuses the event itself as its replacement and a long reason', async () => {
    const id = await anEvent()
    expect((await submit(id, { cancelled: true, replacement: id })).status).toBe(400)
    expect((await submit(id, { cancelled: true, cancelReason: 'x'.repeat(141) })).status).toBe(400)
  })

  it('is off on a copy, without reason and replacement', async () => {
    const id = await anEvent({ cancelled: true, cancelReason: 'Krank.', replacement: await anEvent() })
    const { status, body } = await rest(editor, 'POST', `/events/${id}/duplicate`, {})
    expect(status).toBe(200)
    const copy = await payload.findByID({ collection: 'events', id: (body.doc as Doc).id, draft: true, depth: 0 })
    expect(copy.title).toContain(TEXTS.title)
    expect(copy.cancelled).toBe(false)
    expect(copy.cancelReason ?? null).toBeNull()
    expect(copy.replacement ?? null).toBeNull()
  })

  it('survives the deletion of the replacement', async () => {
    const replacement = await anEvent()
    const id = await anEvent({ cancelled: true, replacement })
    await payload.delete({ collection: 'events', id: replacement })
    expect(await online(id)).toMatchObject({ cancelled: true, replacement: null })
  })
})

describe('the replacement date', () => {
  const SECRET = 'GEHEIMER ERSATZ'
  const notLinked: [string, () => Promise<number>][] = [
    ['a draft', () => anEvent({ title: SECRET, slug: `geheim-${randomUUID()}` }, { draft: true })],
    ['not approved', () => anEvent({ title: SECRET, slug: `geheim-${randomUUID()}`, reviewStatus: 'in_review' })],
    ['cancelled itself', () => anEvent({ slug: `geheim-${randomUUID()}`, cancelled: true })],
  ]

  it('is linked with its live day, not with that of a newer draft', async () => {
    const replacement = await anEvent({ slug: 'ersatz-live', date: day('2031-04-01') })
    await aNewDraft('events', replacement, { date: day('2031-05-01') })
    const id = await anEvent({ cancelled: true, replacement })
    expect((await loadReplacements([await online(id)])).get(id)).toEqual({
      href: '/events/ersatz-live',
      date: day('2031-04-01'),
    })
  })

  it.each(notLinked)('is not mentioned anywhere while it is %s', async (_what, make) => {
    const id = await anEvent({ cancelled: true, replacement: await make() })
    const ev = await online(id)
    expect((await loadReplacements([ev])).size).toBe(0)

    const list = (await startPageEvents(day('2031-01-01'))).find((e) => e.id === id)
    expect(list).toMatchObject({ cancelled: true })
    expect(list?.replacement).toBeUndefined()
    const feed = await inFeed(id)
    expect(feed).toContain('STATUS:CANCELLED')
    expect(feed).not.toMatch(/Ersatztermin|geheim/i)
  })
})

describe('visitors', () => {
  it('get the cancellation in the calendar feed, above the event’s own text', async () => {
    const replacement = await anEvent({ slug: 'ersatz-feed', date: day('2031-03-18') })
    const id = await anEvent({ cancelled: true, cancelReason: 'Die Heizung ist aus.', replacement, membersOnly: true })
    const feed = await inFeed(id)
    expect(feed).toContain('STATUS:CANCELLED')
    expect(feed).toContain(`SUMMARY:Abgesagt: ${TEXTS.title} (Nur für Mitglieder)`)
    expect(feed).toMatch(
      /DESCRIPTION:Abgesagt: Die Heizung ist aus\.\\nErsatztermin: Di\.\\, 18\. März 2031\\, http\S+\/events\/ersatz-feed\\n\\nKomm vorbei/,
    )
  })

  it('get every other event in the feed as before', async () => {
    const feed = await inFeed(await anEvent())
    expect(feed).toContain(`SUMMARY:${TEXTS.title}\r\nDESCRIPTION:${TEXTS.description}\r\n`)
    expect(feed).not.toMatch(/STATUS|Abgesagt/)
  })

  it('see it in the page title and link preview', async () => {
    const slug = `abgesagt-${randomUUID()}`
    await anEvent({ slug, cancelled: true, cancelReason: 'Krank.' })
    const meta = await generateMetadata({ params: Promise.resolve({ slug }) })
    expect(meta).toMatchObject({
      title: `Abgesagt: ${TEXTS.title} am 4. März 2031`,
      description: `Krank. ${TEXTS.description}`,
      openGraph: { title: `Abgesagt: ${TEXTS.title} am 4. März 2031` },
    })
  })

  it('see it in the search', async () => {
    const word = `Xylofon${randomUUID().slice(0, 6)}`
    await anEvent({ title: word, cancelled: true })
    resetSearchIndex()
    expect((await search(word)).hits).toMatchObject([{ cancelled: true }])
  })
})

describe('the start-page carousel', () => {
  it('skips cancelled events, ahead and as the latest one', async () => {
    const off = await anEvent({ date: day('2090-01-01'), cancelled: true })
    const next = await anEvent({ date: day('2090-01-02') })
    expect((await heroContent(day('2089-12-31'))).event?.id).toBe(next)
    // Nothing ahead any more: the latest event, which the cancelled one must not be.
    await anEvent({ date: day('2090-01-03'), cancelled: true })
    expect((await heroContent(day('2090-06-01'))).event?.id).toBe(next)
    expect(off).not.toBe(next)
  })
})

describe('a cancelled date of a series', () => {
  const NOW = new Date('2031-01-06T09:00:00.000Z') // a Monday
  const aSeries = async (data: object = {}) =>
    (await payload.create({
      collection: 'series',
      data: {
        title: 'Offene Tür',
        slug: `reihe-${randomUUID()}`,
        timeLabel: '18–21',
        schedule: { kind: 'weekly', weekday: '2' },
        _status: 'published',
        reviewStatus: 'approved',
        ...data,
      } as never,
      context: { [EDITORIAL_SKIP]: true, [SKIP_SERIES_DATES]: true },
    })) as Series
  const datesOf = async (series: Series) =>
    (await payload.find({ collection: 'events', where: { series: { equals: series.id } }, sort: 'date', limit: 0 }))
      .docs

  it('stays cancelled, follows the series otherwise and is not created again', async () => {
    const series = await aSeries()
    await generateDatesFor(payload, series, { now: NOW })
    const dates = await datesOf(series)
    const first = elementAt(dates, 0)
    const others = dates.slice(1)
    await submit(first.id, { cancelled: true, cancelReason: 'Krank.' })
    await approve(first.id)
    expect((await online(first.id)).seriesOverrides).toEqual([])

    const changed = (await payload.update({
      collection: 'series',
      id: series.id,
      data: { timeLabel: '19–22' },
      context: { [EDITORIAL_SKIP]: true, [SKIP_SERIES_DATES]: true },
    })) as Series
    await syncSeriesDates(payload, changed, { now: NOW })
    expect(await generateDatesFor(payload, changed, { now: NOW })).toEqual([])

    expect(await online(first.id)).toMatchObject({ cancelled: true, cancelReason: 'Krank.', timeLabel: '19–22' })
    const after = await datesOf(series)
    expect(after).toHaveLength(others.length + 1)
    expect(after.filter((e) => e.cancelled)).toHaveLength(1)
  })

  it('leaves room for the next one that takes place, however long the break', async () => {
    const series = await aSeries({ schedule: { kind: 'none' } })
    const date = (d: string, cancelled: boolean) =>
      anEvent({ series: series.id, date: day(d), cancelled, slug: `r-${randomUUID()}` })
    const break_ = ['2032-01-06', '2032-01-13', '2032-01-20', '2032-01-27']
    const ids: number[] = []
    for (const d of break_) ids.push(await date(d, true))
    const next = await date('2032-02-03', false)
    await date('2032-02-10', false)

    const upcoming = await upcomingDates({ series: { equals: series.id } }, 3)
    expect(upcoming.map((e) => e.id)).toEqual([ids[0], ids[1], next])

    const loaded = (await startPageEvents(day('2032-01-01'))).map((e) => e.id)
    expect(loaded).toEqual(expect.arrayContaining([ids[0], next]))
  })
})
