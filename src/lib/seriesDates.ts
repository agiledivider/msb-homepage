import type { Payload, PayloadRequest } from 'payload'
import type { Series } from '../payload-types'
import { EDITORIAL_SKIP } from '../plugins/editorial/types'
import { addMonths, asDay, berlinDay, type Day, plannedDays, scheduleFrom } from './seriesSchedule'

/**
 * A series creates its upcoming dates by itself (S5.38): for the next
 * WINDOW_MONTHS, every planned day without a date of that series gets one.
 * Runs when a live series is saved, every few hours in the server and once on
 * start (prod seed). Idempotent: a day that has a date (by its planned day or
 * its actual day, so a moved date counts for both) or that was skipped is
 * never created again.
 */

export const WINDOW_MONTHS = 3
/** Context flag: save a series without creating its dates right away (tests, seeds). */
export const SKIP_SERIES_DATES = 'skipSeriesDates'
const SKIP = { [EDITORIAL_SKIP]: true }

type Opts = { now?: Date; req?: PayloadRequest }

const idOf = (v: unknown): number | undefined =>
  typeof v === 'number' ? v : typeof v === 'object' && v && 'id' in v ? (v as { id: number }).id : undefined

/** Is this series live, so its dates may go live without their own review? */
export const isLiveSeries = (s: Pick<Series, '_status' | 'reviewStatus'>) =>
  s._status === 'published' && s.reviewStatus === 'approved'

/** Creates the missing dates of one live series; returns the days created. */
export async function generateDatesFor(payload: Payload, series: Series, { now = new Date(), req }: Opts = {}) {
  const schedule = scheduleFrom(series.schedule)
  if (!isLiveSeries(series) || schedule.kind === 'none') return []
  const from = berlinDay(now)
  const to = addMonths(from, WINDOW_MONTHS)

  const [existing, skips] = await Promise.all([
    payload.find({
      collection: 'events',
      where: { series: { equals: series.id } },
      limit: 0,
      pagination: false,
      depth: 0,
      req,
    }),
    payload.find({
      collection: 'series-skips',
      where: { series: { equals: series.id } },
      limit: 0,
      pagination: false,
      depth: 0,
      req,
    }),
  ])
  const taken = new Set(existing.docs.flatMap((e) => [asDay(e.seriesSlot), asDay(e.date)].filter(Boolean)))
  const days = plannedDays(schedule, {
    from,
    to,
    extra: (series.schedule?.extraDates ?? []).flatMap((x) => asDay(x.date) ?? []),
    pauses: (series.schedule?.pauses ?? []).flatMap((p) => {
      const [a, b] = [asDay(p.from), asDay(p.to)]
      return a && b ? [{ from: a, to: b }] : []
    }),
    skipped: skips.docs.flatMap((s) => asDay(s.date) ?? []),
  }).filter((d) => !taken.has(d))

  for (const day of days) {
    await payload.create({
      collection: 'events',
      data: {
        title: series.title,
        slug: await freeSlug(payload, `${series.slug}-${day}`, req),
        date: `${day}T12:00:00.000Z`,
        timeLabel: series.timeLabel,
        location: series.location,
        category: series.category,
        tagColor: series.tagColor,
        membersOnly: series.membersOnly,
        image: idOf(series.image),
        description: series.description,
        workshops: (series.workshops ?? []).flatMap((w) => idOf(w) ?? []),
        series: series.id,
        seriesSlot: `${day}T12:00:00.000Z`,
        _status: 'published',
        reviewStatus: 'approved',
      },
      context: SKIP,
      depth: 0,
      req,
    })
  }
  if (days.length) payload.logger.info(`series "${series.slug}": created ${days.length} dates (${days.join(', ')})`)
  return days
}

/** Every live series; returns how many dates were created. */
export async function generateSeriesDates(payload: Payload, opts: Opts = {}): Promise<number> {
  const { docs } = await payload.find({
    collection: 'series',
    where: { and: [{ _status: { equals: 'published' } }, { reviewStatus: { equals: 'approved' } }] },
    limit: 0,
    pagination: false,
    depth: 0,
    draft: false,
    req: opts.req,
  })
  let created = 0
  for (const series of docs) created += (await generateDatesFor(payload, series, opts)).length
  return created
}

/** `offene-tuer-2027-01-19`, or with a suffix when a hand-made date already uses it. */
async function freeSlug(payload: Payload, base: string, req?: PayloadRequest): Promise<string> {
  for (let n = 1; ; n++) {
    const slug = n === 1 ? base : `${base}-${n}`
    const { totalDocs } = await payload.count({ collection: 'events', where: { slug: { equals: slug } }, req })
    if (totalDocs === 0) return slug
  }
}

/** A deleted date of a series is skipped from then on (S5.38), unless it lies in the past. */
export async function recordSkip(
  payload: Payload,
  { series, day, now = new Date(), req }: { series: number; day: Day; now?: Date; req?: PayloadRequest },
) {
  if (day < berlinDay(now)) return false
  const exists = await payload.count({
    collection: 'series-skips',
    where: { and: [{ series: { equals: series } }, { date: { equals: `${day}T12:00:00.000Z` } }] },
    req,
  })
  if (exists.totalDocs) return false
  await payload.create({
    collection: 'series-skips',
    data: { series, date: `${day}T12:00:00.000Z` },
    overrideAccess: true,
    req,
  })
  return true
}

export { idOf as relationId }
