/**
 * S5.40: the start page loads its events so that weekly series can't push
 * one-off events out, and shows each series only with its next date.
 */
import type { Payload } from 'payload'
import { prerender } from 'react-dom/static'
import { beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('next/headers', () => ({
  draftMode: async () => ({ isEnabled: false }),
  headers: async () => new Headers(),
}))

import StartPage from '@/app/(frontend)/page'
import { startOfTodayBerlin } from '@/lib/eventTime'
import { heroContent } from '@/lib/heroContent'
import { nextPerSeries } from '@/lib/nextPerSeries'
import { findPublic } from '@/lib/publicData'
import { startPageEvents } from '@/lib/startPageEvents'
import { EDITORIAL_SKIP } from '@/plugins/editorial/types'

const SKIP = { context: { [EDITORIAL_SKIP]: true } } as const
const LIVE = { _status: 'published', reviewStatus: 'approved' } as const
const WEEKS = 20
const DAY = 24 * 60 * 60 * 1000
const today = startOfTodayBerlin()
/** Noon, `days` from today. */
const inDays = (days: number) => new Date(today.getTime() + days * DAY + DAY / 2)

let payload: Payload
const aSeries = (slug: string, state: object = LIVE) =>
  payload.create({ collection: 'series', data: { title: `Reihe ${slug}`, slug, ...state } as never, ...SKIP })
const anEvent = (slug: string, days: number, overrides: object = {}) =>
  payload.create({
    collection: 'events',
    data: { title: slug, slug, date: inDays(days).toISOString(), timeLabel: '18–21', ...LIVE, ...overrides } as never,
    ...SKIP,
  })
const slugsOf = (events: { href: string }[]) => events.map((e) => e.href.replace('/events/', ''))
const load = () => startPageEvents(today.toISOString())
/** What the list shows, before its limit, to someone looking `days` from today. */
const shownIn = async (days: number) =>
  slugsOf(
    nextPerSeries(
      (await load()).map((e) => ({ ...e, date: new Date(e.date) })),
      inDays(days),
    ),
  )

beforeAll(async () => {
  const { getPayloadClient } = await import('@/lib/getPayload')
  payload = await getPayloadClient()
  const tuer = await aSeries('tuer')
  const treff = await aSeries('treff')
  const geheim = await aSeries('geheim', { _status: 'draft', reviewStatus: 'draft' })
  for (let week = 0; week < WEEKS; week++) {
    // The second date has a note of its own (S5.39) and still belongs to its series.
    await anEvent(`tuer-${week}`, 1 + week * 7, {
      series: tuer.id,
      ...(week === 1 ? { seriesNote: 'Heute: Löten' } : {}),
    })
    await anEvent(`treff-${week}`, 2 + week * 7, { series: treff.id })
    await anEvent(`geheim-${week}`, 3 + week * 7, { series: geheim.id })
  }
  await anEvent('entwurf', 1, { _status: 'draft', reviewStatus: 'draft' })
  await anEvent('lan-party', 100)
  await anEvent('cnc-kurs', 130)
})

describe('start page events', () => {
  it('shows the next date of each series and the one-off events far ahead', async () => {
    expect(await shownIn(0)).toEqual(['tuer-0', 'treff-0', 'geheim-0', 'lan-party', 'cnc-kurs'])
  })

  it('moves on to the following date in an old bundle, one with a note of its own too', async () => {
    expect(await shownIn(4)).toEqual(['tuer-1', 'treff-1', 'geheim-1', 'lan-party', 'cnc-kurs'])
    expect(await shownIn(60)).toEqual(['tuer-9', 'treff-9', 'geheim-9', 'lan-party', 'cnc-kurs'])
  })

  it('does not load every date of a long series', async () => {
    expect(slugsOf(await load()).filter((slug) => slug.startsWith('tuer-'))).toHaveLength(12)
  })

  it('says nothing about a series that is not live, not even its id', async () => {
    const events = await load()
    expect(JSON.stringify(events)).not.toContain('Reihe geheim')
    expect(new Set(events.map((e) => e.series))).toEqual(new Set([0, 1, 2, undefined]))
  })

  it('renders five events, each series once', async () => {
    const html = await new Response((await prerender(await StartPage())).prelude).text()
    const list = html.slice(html.indexOf('Was läuft'), html.indexOf('Öffnungszeiten'))
    const slugs = [...list.matchAll(/href="\/events\/([^"]+)"/g)].map((m) => m[1])
    expect([...new Set(slugs)]).toEqual(['tuer-0', 'treff-0', 'geheim-0', 'lan-party', 'cnc-kurs'])
  })

  it('gives the hero one event: the next date', async () => {
    expect((await heroContent(today.toISOString())).event?.slug).toBe('tuer-0')
  })

  it('leaves every date to the events page and the calendar', async () => {
    const { totalDocs } = await findPublic({ collection: 'events', limit: 2000 })
    expect(totalDocs).toBe(3 * WEEKS + 2)
  })
})
