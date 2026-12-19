import type { Payload } from 'payload'
import { EDITORIAL_SKIP } from '../plugins/editorial/types'

/**
 * The first recurring series and their existing dates (S5.32). Falk chose
 * the series on 2026-12-19 (no merging: Maker Brunch stays its own series)
 * and checks this list in the commit. Event slugs, not IDs, so it matches
 * staging and a dev DB seeded from the same legacy import alike.
 */
export const INITIAL_SERIES: ReadonlyArray<{ slug: string; title: string; events: readonly string[] }> = [
  {
    slug: 'offene-tuer',
    title: 'Offene Tür',
    events: [
      'offene-tuer-2026-12-01',
      'offene-tuer-2026-12-08',
      'offene-tuer-2026-12-15',
      'offene-tuer-2026-12-22',
      'offene-tuer-2026-12-29',
      'offene-tuer-2027-01-05',
      'offene-tuer-2027-01-12',
    ],
  },
  {
    slug: 'handarbeitstreff',
    title: 'Handarbeitstreff',
    events: [
      'handarbeit-im-msg-es-geht-wieder-los-am-04-07-2021',
      'handarbeitstreff-am-03-10',
      'handarbeitstreff-am-08-11-2021-11-00-16-00-uhr',
      'handarbeitstreff-am-05-12-2021',
      'virtueller-handarbeitstreff-am-06-02-2022',
      'handarbeitstreff-am-03-04-2022',
      'handarbeitstreff-verschoben-auf-den-08-05',
      'handarbeitstreff-im-juni-am-12-06',
      'handarbeitstreff-am-03-07-2022',
      'handarbeitstreff-am-03-07-2023', // 07.08.2022 (slug from the old site)
      'handarbeitstreff-am-03-07-2024', // 04.09.2022 (slug from the old site)
      'handarbeitstreff-am-02-10-2022',
      'handarbeitstreff-am-04-12-2022',
      'sonntag-05-02-2023-handarbeits-brunch',
      'sonntag-05-02-2023-handarbeits-brunch-2', // 05.03.2023
      'sonntag-02-04-2023-handarbeitstreff',
      'handarbeitstreff-07-05-2023-11-00-15-00-uhr',
      'handarbeitstreff-16-07-2023',
      'handarbeitstreff-05-11-2023',
      'handarbeitstreff-10-03-2024',
      'handarbeitstreff-am-06-10-10-00-14-00',
      'handarbeitstreff-am-04-05-2025-vorstellung-neue-maschinen',
      'handarbeitstreff-am-05-07-2025',
      'handarbeitstreff-2026-12-06', // "Handarbeitstreff & Makerbrunch"
      'handarbeitstreff-2027-01-03', // 17.01.2027, "Handarbeitstreff & Makerbrunch"
      'handarbeitstreff-2027-02-07', // "Handarbeitstreff & Makerbrunch"
    ],
  },
  {
    slug: 'maker-brunch',
    title: 'Maker Brunch',
    events: [
      'maker-brunch-am-18-10-2026',
      'maker-brunch-am-18-10-2027', // 15.11.2026
      'maker-brunch-am-20-12-2026',
    ],
  },
  {
    slug: 'spieleabend',
    title: 'Spieleabend',
    events: ['spieleabend-2027-01-19', 'spieleabend-2027-02-16'],
  },
  {
    slug: 'mitgliedertreffen',
    title: 'Monatliches Mitgliedertreffen',
    events: ['mitgliedertreffen-2026-12-15', 'mitgliedertreffen-2027-01-15', 'mitgliedertreffen-2027-02-15'],
  },
]

const SKIP = { context: { [EDITORIAL_SKIP]: true } } as const

export type SeriesSeedResult = { created: number; assigned: number; skippedDrafts: string[] }

/**
 * Creates the initial series and assigns their existing dates. Runs on every
 * start (prod seed) and in `pnpm seed`; idempotent:
 *  - the series are created (as drafts, title only: editors write the text)
 *    only while there is no series at all, so a renamed or deleted one never
 *    comes back;
 *  - a date is assigned only while it has no series, and a date whose latest
 *    version is an unpublished draft is skipped, so an editor's work is never
 *    published by this.
 */
export async function seedInitialSeries(payload: Payload): Promise<SeriesSeedResult> {
  let created = 0
  const { totalDocs } = await payload.find({ collection: 'series', limit: 0, draft: true })
  if (totalDocs === 0) {
    for (const s of INITIAL_SERIES) {
      await payload.create({ collection: 'series', data: { title: s.title, slug: s.slug }, draft: true, ...SKIP })
      created++
    }
  }

  let assigned = 0
  const skippedDrafts: string[] = []
  for (const s of INITIAL_SERIES) {
    const series = await payload.find({
      collection: 'series',
      where: { slug: { equals: s.slug } },
      limit: 1,
      depth: 0,
      draft: true,
    })
    const seriesId = series.docs[0]?.id
    if (seriesId === undefined) continue
    const { docs } = await payload.find({
      collection: 'events',
      where: { and: [{ slug: { in: [...s.events] } }, { series: { exists: false } }] },
      limit: 0,
      pagination: false,
      depth: 0,
    })
    for (const ev of docs) {
      const latest = await payload.findVersions({
        collection: 'events',
        where: { parent: { equals: ev.id } },
        sort: '-updatedAt',
        limit: 1,
        depth: 0,
      })
      if (latest.docs[0] && latest.docs[0].version._status !== 'published') {
        skippedDrafts.push(ev.slug ?? String(ev.id))
        continue
      }
      await payload.update({ collection: 'events', id: ev.id, data: { series: seriesId }, depth: 0, ...SKIP })
      assigned++
    }
  }
  // Quiet once done: skipped drafts would otherwise be logged on every start.
  if (created || assigned)
    payload.logger.info(
      `series: created ${created}, assigned ${assigned} dates${skippedDrafts.length ? `, skipped drafts: ${skippedDrafts.join(', ')}` : ''}`,
    )
  return { created, assigned, skippedDrafts }
}
