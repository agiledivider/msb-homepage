/**
 * S5.32: recurring series. The conversion creates the first series once and
 * assigns their existing dates without touching editors' work; a series is
 * public only once published and approved. Tier B: Local API on a throwaway DB.
 */
import type { Payload } from 'payload'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { EDITORIAL_SKIP } from '@/plugins/editorial/types'
import { INITIAL_SERIES, seedInitialSeries } from '@/seed/series'
import { elementAt } from '../helpers/elementAt'

const SKIP = { context: { [EDITORIAL_SKIP]: true } } as const
let payload: Payload

const OFFENE_TUER = 'offene-tuer-2026-12-01'
const HANDARBEIT = 'handarbeitstreff-am-05-07-2025'
const DRAFTED = 'offene-tuer-2026-12-08'
const ONE_OFF = 'series-test-lan-party'

const anEvent = (slug: string, overrides: Record<string, unknown> = {}) => ({
  title: `Termin ${slug}`,
  slug,
  date: '2026-12-01T12:00:00.000Z',
  _status: 'published',
  reviewStatus: 'approved',
  ...overrides,
})
const event = async (slug: string, draft = false) =>
  elementAt(
    (await payload.find({ collection: 'events', where: { slug: { equals: slug } }, draft, depth: 0, limit: 1 })).docs,
    0,
  )
const seriesId = async (slug: string) =>
  (await payload.find({ collection: 'series', where: { slug: { equals: slug } }, draft: true, limit: 1 })).docs[0]?.id

beforeAll(async () => {
  const { getPayloadClient } = await import('@/lib/getPayload')
  payload = await getPayloadClient()
})

// No series and fresh dates for every test, so each stands alone in any order (S6.9).
beforeEach(async () => {
  const slugs = [OFFENE_TUER, HANDARBEIT, DRAFTED, ONE_OFF]
  await payload.delete({ collection: 'events', where: { slug: { in: slugs } }, ...SKIP })
  await payload.delete({ collection: 'series', where: { id: { exists: true } }, ...SKIP })
  for (const slug of [OFFENE_TUER, HANDARBEIT, ONE_OFF])
    await payload.create({ collection: 'events', data: anEvent(slug) as never, ...SKIP })
  // an editor has an unpublished change on top of the published date: leave it alone
  const drafted = await payload.create({ collection: 'events', data: anEvent(DRAFTED) as never, ...SKIP })
  await payload.update({
    collection: 'events',
    id: drafted.id,
    draft: true,
    data: { title: 'Offene Tür (geändert)', _status: 'draft' } as never,
    ...SKIP,
  })
})

describe('seedInitialSeries', () => {
  it('lists the five series Falk chose, each date in one series only', () => {
    expect(INITIAL_SERIES.map((s) => s.slug)).toEqual([
      'offene-tuer',
      'handarbeitstreff',
      'maker-brunch',
      'spieleabend',
      'mitgliedertreffen',
    ])
    const all = INITIAL_SERIES.flatMap((s) => s.events)
    expect(new Set(all).size).toBe(all.length)
  })

  it('creates the series as drafts and assigns published dates, keeping them live', async () => {
    const result = await seedInitialSeries(payload)
    expect(result.created).toBe(5)
    expect(result.assigned).toBe(2)
    expect(result.skippedDrafts).toEqual([DRAFTED])

    const offen = await event(OFFENE_TUER)
    expect(offen.series).toBe(await seriesId('offene-tuer'))
    expect(offen._status).toBe('published')
    expect(offen.reviewStatus).toBe('approved')
    expect((await event(HANDARBEIT)).series).toBe(await seriesId('handarbeitstreff'))
    expect((await event(ONE_OFF)).series ?? null).toBeNull()

    const drafted = await event(DRAFTED, true)
    expect(drafted.title).toBe('Offene Tür (geändert)') // the editor's draft survived
    expect(drafted.series ?? null).toBeNull()

    const { docs } = await payload.find({ collection: 'series', draft: true, limit: 10 })
    expect(docs.every((s) => s._status === 'draft')).toBe(true)
  })

  it('changes nothing on a second run', async () => {
    await seedInitialSeries(payload)
    const again = await seedInitialSeries(payload)
    expect(again).toEqual({ created: 0, assigned: 0, skippedDrafts: [DRAFTED] })
  })

  it('never brings back a series an editor deleted', async () => {
    await seedInitialSeries(payload)
    await payload.delete({ collection: 'series', where: { slug: { equals: 'maker-brunch' } }, ...SKIP })
    expect((await seedInitialSeries(payload)).created).toBe(0)
    expect(await seriesId('maker-brunch')).toBeUndefined()
  })
})

describe('series on the public site', () => {
  it('is public only once published and approved', async () => {
    const { findPublic } = await import('@/lib/publicData')
    await seedInitialSeries(payload)
    const live = () => findPublic({ collection: 'series', where: { slug: { equals: 'offene-tuer' } } })
    expect((await live()).docs).toHaveLength(0)

    await payload.update({
      collection: 'series',
      id: (await seriesId('offene-tuer')) as number,
      data: { _status: 'published', reviewStatus: 'approved' } as never,
      ...SKIP,
    })
    expect((await live()).docs.map((s) => s.title)).toEqual(['Offene Tür'])
  })

  it('finds the dates of a series', async () => {
    const { findPublic } = await import('@/lib/publicData')
    await seedInitialSeries(payload)
    const { docs } = await findPublic({
      collection: 'events',
      where: { series: { equals: await seriesId('offene-tuer') } },
    })
    expect(docs.map((e) => e.slug)).toEqual([OFFENE_TUER])
  })
})
