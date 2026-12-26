/**
 * S5.38: a live series with a rule creates its upcoming dates by itself, never
 * twice, and leaves out paused, moved and deleted ones. Tier B: Local API on a
 * throwaway DB. A fixed "now" in 2030 keeps the tests off the real calendar.
 */
import type { Payload } from 'payload'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  generateDatesFor,
  generateSeriesDates,
  recordOwnChanges,
  SKIP_SERIES_DATES,
  syncSeriesDates,
} from '@/lib/seriesDates'
import { startSeriesDatesTimer } from '@/lib/seriesDatesTimer'
import type { Series } from '@/payload-types'
import { EDITORIAL_SKIP } from '@/plugins/editorial/types'
import { elementAt } from '../helpers/elementAt'

const NOW = new Date('2030-01-01T09:00:00.000Z') // a Tuesday
const QUIET = { context: { [EDITORIAL_SKIP]: true, [SKIP_SERIES_DATES]: true } } as const
const SKIP = { context: { [EDITORIAL_SKIP]: true } } as const
let payload: Payload

const aSeries = (slug: string, overrides: Record<string, unknown> = {}) => ({
  title: 'Offene Tür',
  slug,
  timeLabel: '18–21',
  location: 'Kennedyallee 18',
  category: 'FÜR ALLE · KOSTENLOS',
  description: 'Schau vorbei.',
  membersOnly: false,
  schedule: { kind: 'weekly', weekday: '2' },
  _status: 'published',
  reviewStatus: 'approved',
  ...overrides,
})
const create = async (slug: string, overrides: Record<string, unknown> = {}) =>
  (await payload.create({ collection: 'series', data: aSeries(slug, overrides) as never, ...QUIET })) as Series
const datesOf = async (series: Series) =>
  (
    await payload.find({
      collection: 'events',
      where: { series: { equals: series.id } },
      sort: 'date',
      limit: 0,
      pagination: false,
      depth: 0,
    })
  ).docs
const days = async (series: Series) => (await datesOf(series)).map((e) => e.date.slice(0, 10))

beforeAll(async () => {
  const { getPayloadClient } = await import('@/lib/getPayload')
  payload = await getPayloadClient()
})

// Each test makes its own series (unique slug) and starts without dates (S6.9).
beforeEach(async () => {
  await payload.delete({ collection: 'events', where: { slug: { like: 'sd-' } }, ...SKIP })
  await payload.delete({ collection: 'series-skips', where: { id: { exists: true } }, ...SKIP })
  await payload.delete({ collection: 'series', where: { slug: { like: 'sd-' } }, ...SKIP })
})

describe('a live series with a rule', () => {
  it('creates live dates for the next 3 months, with the series details', async () => {
    const s = await create('sd-weekly')
    const created = await generateDatesFor(payload, s, { now: NOW })
    expect(created[0]).toBe('2030-01-01')
    expect(created.at(-1)).toBe('2030-03-26')
    expect(created).toHaveLength(13)

    const first = elementAt(await datesOf(s), 0)
    expect(first).toMatchObject({
      title: 'Offene Tür',
      slug: 'sd-weekly-2030-01-01',
      timeLabel: '18–21',
      location: 'Kennedyallee 18',
      category: 'FÜR ALLE · KOSTENLOS',
      description: 'Schau vorbei.',
      _status: 'published',
      reviewStatus: 'approved',
    })
    expect(first.seriesSlot?.slice(0, 10)).toBe('2030-01-01')
  })

  it('creates nothing on a second run', async () => {
    const s = await create('sd-twice')
    await generateDatesFor(payload, s, { now: NOW })
    expect(await generateDatesFor(payload, s, { now: NOW })).toEqual([])
    expect(await generateSeriesDates(payload, { now: NOW })).toBe(0)
  })

  it('keeps a hand-made date on a planned day and does not double it', async () => {
    const s = await create('sd-handmade')
    await payload.create({
      collection: 'events',
      data: { title: 'Offene Tür', slug: 'sd-handmade-by-hand', date: '2030-01-08T12:00:00.000Z', series: s.id },
      ...SKIP,
    })
    const created = await generateDatesFor(payload, s, { now: NOW })
    expect(created).not.toContain('2030-01-08')
    expect((await days(s)).filter((d) => d === '2030-01-08')).toHaveLength(1)
  })

  it('does not bring back a date that was moved to another day', async () => {
    const s = await create('sd-moved')
    await generateDatesFor(payload, s, { now: NOW })
    const date = (await datesOf(s)).find((e) => e.date.startsWith('2030-01-08'))
    await payload.update({
      collection: 'events',
      id: date?.id as number,
      data: { date: '2030-01-09T12:00:00.000Z' },
      ...SKIP,
    })
    expect(await generateDatesFor(payload, s, { now: NOW })).toEqual([])
    expect(await days(s)).not.toContain('2030-01-08')
  })

  it('skips a deleted date until the skip is removed', async () => {
    const s = await create('sd-deleted')
    await generateDatesFor(payload, s, { now: NOW })
    await payload.delete({ collection: 'events', where: { slug: { equals: 'sd-deleted-2030-01-15' } }, ...SKIP })

    const skips = await payload.find({ collection: 'series-skips', where: { series: { equals: s.id } } })
    expect(skips.docs.map((x) => x.date.slice(0, 10))).toEqual(['2030-01-15'])
    expect(await generateDatesFor(payload, s, { now: NOW })).toEqual([])

    await payload.delete({ collection: 'series-skips', id: elementAt(skips.docs, 0).id })
    expect(await generateDatesFor(payload, s, { now: NOW })).toEqual(['2030-01-15'])
  })

  it('leaves out pauses and adds extra dates', async () => {
    const s = await create('sd-pause', {
      schedule: {
        kind: 'weekly',
        weekday: '2',
        pauses: [{ from: '2030-01-01T12:00:00.000Z', to: '2030-03-01T12:00:00.000Z' }],
        extraDates: [{ date: '2030-02-14T12:00:00.000Z' }],
      },
    })
    expect(await generateDatesFor(payload, s, { now: NOW })).toEqual([
      '2030-02-14',
      '2030-03-05',
      '2030-03-12',
      '2030-03-19',
      '2030-03-26',
    ])
  })

  it('names a date after the series and steps around a slug already in use', async () => {
    const s = await create('sd-slug', { schedule: { kind: 'dayOfMonth', dayOfMonth: 15 } })
    await payload.create({
      collection: 'events',
      data: { title: 'Anderes', slug: 'sd-slug-2030-01-15', date: '2029-06-01T12:00:00.000Z' },
      ...SKIP,
    })
    await generateDatesFor(payload, s, { now: NOW })
    expect((await datesOf(s)).map((e) => e.slug)).toEqual([
      'sd-slug-2030-01-15-2',
      'sd-slug-2030-02-15',
      'sd-slug-2030-03-15',
    ])
  })
})

describe('series that create nothing', () => {
  it.each([
    ['a draft', { _status: 'draft', reviewStatus: 'draft' }],
    ['a series without approval', { reviewStatus: 'in_review' }],
    ['a series without a rule', { schedule: { kind: 'none' } }],
  ])('%s', async (_name, overrides) => {
    const s = await create(`sd-none-${Math.random().toString(36).slice(2, 8)}`, overrides)
    expect(await generateDatesFor(payload, s, { now: NOW })).toEqual([])
    expect(await datesOf(s)).toEqual([])
  })
})

describe('the rule form', () => {
  it('refuses a half-filled rule instead of saving one that creates nothing', async () => {
    const failsOn = (path: string) => ({ data: { errors: [expect.objectContaining({ path })] } })
    await expect(create('sd-half', { schedule: { kind: 'weekly' } })).rejects.toMatchObject(failsOn('schedule.weekday'))
    await expect(create('sd-half2', { schedule: { kind: 'everyNWeeks', interval: 2 } })).rejects.toMatchObject(
      failsOn('schedule.startDate'),
    )
  })
})

describe('when dates are created', () => {
  it('right away when a live series is saved', async () => {
    const s = (await payload.create({ collection: 'series', data: aSeries('sd-on-save') as never, ...SKIP })) as Series
    expect((await datesOf(s)).length).toBeGreaterThan(10) // the next 3 months of Tuesdays, from today
  })

  it('never by the timer in tests, builds or scripts', () => {
    expect(startSeriesDatesTimer(payload, { NODE_ENV: 'test', NEXT_RUNTIME: 'nodejs' })).toBe(false)
    expect(startSeriesDatesTimer(payload, { NODE_ENV: 'production' })).toBe(false)
    expect(
      startSeriesDatesTimer(payload, {
        NODE_ENV: 'production',
        NEXT_RUNTIME: 'nodejs',
        NEXT_PHASE: 'phase-production-build',
      }),
    ).toBe(false)
  })
})

describe('a date and its series (S5.39)', () => {
  const dateOn = async (s: Series, day: string) =>
    (await datesOf(s)).find((e) => e.date.startsWith(day)) as NonNullable<Awaited<ReturnType<typeof datesOf>>[number]>
  /** A series with its dates, edited later the way the CMS does it (hooks on). */
  const editSeries = async (s: Series, data: Record<string, unknown>) =>
    (await payload.update({ collection: 'series', id: s.id, data: data as never, ...SKIP })) as Series

  it('remembers what a person changed on a date, and forgets it when set back', async () => {
    const s = await create('sd-own')
    await generateDatesFor(payload, s, { now: NOW })
    const date = await dateOn(s, '2030-01-08')
    expect(date.seriesOverrides).toEqual([])

    const edited = await payload.update({
      collection: 'events',
      id: date.id,
      data: { title: 'Offene Tür: Weihnachtsdeko löten', seriesNote: 'Heute löten wir.' },
      ...SKIP,
    })
    expect(edited.seriesOverrides).toEqual(['title'])

    const back = await payload.update({ collection: 'events', id: date.id, data: { title: 'Offene Tür' }, ...SKIP })
    expect(back.seriesOverrides).toEqual([])
  })

  it('upcoming dates follow a series change, except what they changed; past dates stay', async () => {
    const s = await create('sd-follow')
    await generateDatesFor(payload, s, { now: NOW })
    const own = await dateOn(s, '2030-01-08')
    await payload.update({ collection: 'events', id: own.id, data: { location: 'Werkstatt 2' }, ...SKIP })

    const changed = await payload.update({
      collection: 'series',
      id: s.id,
      data: { timeLabel: '19–22', location: 'Kennedyallee 20' } as never,
      ...QUIET,
    })
    // "now" one week in: the date on 1 Jan is past by then.
    const weekLater = { now: new Date('2030-01-07T09:00:00.000Z') }
    const updated = await syncSeriesDates(payload, changed as Series, weekLater)
    expect(updated).not.toContain('sd-follow-2030-01-01')

    const after = await datesOf(s)
    const on = (day: string) => after.find((e) => e.date.startsWith(day))
    expect(on('2030-01-01')).toMatchObject({ timeLabel: '18–21', location: 'Kennedyallee 18' })
    expect(on('2030-01-08')).toMatchObject({ timeLabel: '19–22', location: 'Werkstatt 2' })
    expect(on('2030-01-15')).toMatchObject({ timeLabel: '19–22', location: 'Kennedyallee 20' })
    expect(on('2030-01-15')?.seriesOverrides).toEqual([])
    expect(await syncSeriesDates(payload, changed as Series, weekLater)).toEqual([])
  })

  it('saving a live series updates its upcoming dates right away', async () => {
    const s = (await payload.create({ collection: 'series', data: aSeries('sd-save') as never, ...SKIP })) as Series
    await editSeries(s, { description: 'Neu: mit Kaffee.' })
    const dates = await datesOf(s)
    expect(dates.length).toBeGreaterThan(10)
    expect(dates.every((e) => e.description === 'Neu: mit Kaffee.')).toBe(true)
  })

  it('leaves a date alone while it has a pending draft', async () => {
    const s = await create('sd-draft')
    await generateDatesFor(payload, s, { now: NOW })
    const date = await dateOn(s, '2030-01-08')
    await payload.update({ collection: 'events', id: date.id, data: { seriesNote: 'Entwurf' }, draft: true, ...SKIP })

    const changed = (await payload.update({
      collection: 'series',
      id: s.id,
      data: { timeLabel: '17–20' } as never,
      ...QUIET,
    })) as Series
    expect(await syncSeriesDates(payload, changed, { now: NOW })).not.toContain('sd-draft-2030-01-08')
    const live = await payload.findByID({ collection: 'events', id: date.id, depth: 0 })
    expect(live).toMatchObject({ timeLabel: '18–21', _status: 'published' })
  })

  it('a date made by hand before keeps what differs from its series', async () => {
    const s = await create('sd-legacy')
    const hand = await payload.create({
      collection: 'events',
      data: {
        title: 'Offene Tür im MakerSpace',
        slug: 'sd-legacy-hand',
        date: '2030-01-08T12:00:00.000Z',
        timeLabel: '18–21',
        location: 'Kennedyallee 18',
        category: 'FÜR ALLE · KOSTENLOS',
        description: 'Schau vorbei.',
        _status: 'published',
        reviewStatus: 'approved',
      },
      ...SKIP,
    })
    // Linked the S5.32 way: by a seed with no record of its own changes.
    await payload.update({
      collection: 'events',
      id: hand.id,
      data: { series: s.id },
      context: { [EDITORIAL_SKIP]: true, seriesSync: true },
    })

    expect(await recordOwnChanges(payload)).toBeGreaterThanOrEqual(1)
    expect((await payload.findByID({ collection: 'events', id: hand.id })).seriesOverrides).toEqual(['title'])
    expect(await recordOwnChanges(payload)).toBe(0)

    const changed = (await payload.update({
      collection: 'series',
      id: s.id,
      data: { title: 'Offene Werkstatt' } as never,
      ...QUIET,
    })) as Series
    await syncSeriesDates(payload, changed, { now: NOW })
    expect((await payload.findByID({ collection: 'events', id: hand.id })).title).toBe('Offene Tür im MakerSpace')
  })
})
