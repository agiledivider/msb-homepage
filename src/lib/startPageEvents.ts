import { type EventDTO, toEventDTO } from '@/components/events/model'
import { loadReplacements } from '@/lib/cancelledEvents'
import type { Turn } from '@/lib/nextPerSeries'
import { findPublic } from '@/lib/publicData'

/** An event for the start page's list, with what `nextPerSeries` needs to know. */
export type StartPageEvent = EventDTO & Pick<Turn, 'endDate' | 'series'>

// More than the list shows: it is reduced in the browser, against the
// visitor's clock, so a published bundle needs spare events to fall back on.
const ONE_OFFS = 25
/** A weekly series' three months, as far ahead as series create their dates (S5.38). */
const DATES_PER_SERIES = 12

/**
 * Upcoming events for "Was läuft", soonest first: the next one-off events and,
 * counted separately, the next dates of every series, so that no series can
 * push the others out. `since` is the start of today (Berlin).
 */
export async function startPageEvents(since: string): Promise<StartPageEvent[]> {
  // First only which event belongs to which series, then the chosen ones in full.
  const { docs: rows } = await findPublic({
    collection: 'events',
    where: { date: { greater_than_equal: since } },
    sort: 'date',
    limit: 0, // all of them
    depth: 0, // the series stays an id, live or not
    select: { series: true, cancelled: true },
  })

  const seriesIds = [...new Set(rows.map((r) => r.series ?? null))].filter((id) => id !== null)
  // A running number, so the page says nothing about a series that isn't live.
  const seriesNumber = new Map(rows.map((r) => [r.id, r.series ? seriesIds.indexOf(r.series) : undefined]))

  const taken = new Map<number | undefined, number>()
  const chosen = rows.filter(({ id, cancelled }) => {
    if (cancelled) return true // a long break must not hide the date after it
    const series = seriesNumber.get(id)
    const count = (taken.get(series) ?? 0) + 1
    taken.set(series, count)
    return count <= (series === undefined ? ONE_OFFS : DATES_PER_SERIES)
  })
  if (chosen.length === 0) return []

  const { docs } = await findPublic({
    collection: 'events',
    where: { id: { in: chosen.map((r) => r.id) } },
    sort: 'date',
    limit: chosen.length,
    depth: 2,
  })
  const replacements = await loadReplacements(docs)
  return docs.map((e) => ({ ...toEventDTO(e, replacements), endDate: e.endDate, series: seriesNumber.get(e.id) }))
}
