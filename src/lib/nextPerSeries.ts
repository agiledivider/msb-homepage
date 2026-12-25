import { resolveEventTimes, startOfTodayBerlin } from '@/lib/eventTime'

/** What an event needs to take its turn on the start page. */
export type Turn = {
  date: Date
  endDate?: string | null
  time?: string | null
  /** Same number = same series. Only counts within one list; not the CMS id. Unset for one-off events. */
  series?: number
  cancelled?: boolean
}

/** Start and end as instants; an all-day event starts with its day and isn't over before the day is. */
function span({ date, endDate, time }: Turn): { start: number; end: number } {
  const times = resolveEventTimes(date.toISOString(), endDate, time)
  return times.allDay
    ? { start: startOfTodayBerlin(date).getTime(), end: Number.POSITIVE_INFINITY }
    : { start: times.start.getTime(), end: times.end.getTime() }
}

/** Is `a` rather the next date than `b`? The earlier day; within a day the one not over yet, then the earlier start. */
function comesFirst(a: Turn, b: Turn, now: Date): boolean {
  const days = startOfTodayBerlin(a.date).getTime() - startOfTodayBerlin(b.date).getTime()
  if (days !== 0) return days < 0
  const [spanA, spanB] = [span(a), span(b)]
  const [overA, overB] = [spanA.end <= now.getTime(), spanB.end <= now.getTime()]
  return overA === overB ? spanA.start < spanB.start : overB
}

/** The next date of every series, by series. */
function nextDates<T extends Turn>(events: T[], now: Date): Map<number, T> {
  const next = new Map<number, T>()
  for (const e of events) {
    if (e.series === undefined) continue
    const best = next.get(e.series)
    if (!best || comesFirst(e, best, now)) next.set(e.series, e)
  }
  return next
}

/**
 * What is still to come at `now`, each series only with its next date (S5.40). If that one is cancelled it stays, and
 * the next date that takes place follows (S5.34); further cancelled ones are left out. Like everywhere on the site an
 * event counts as upcoming for its whole Berlin day. Keeps the given order.
 */
export function nextPerSeries<T extends Turn>(events: T[], now: Date): T[] {
  const today = startOfTodayBerlin(now).getTime()
  const upcoming = events.filter((e) => e.date.getTime() >= today)

  const takingPlace = nextDates(
    upcoming.filter((e) => !e.cancelled),
    now,
  )
  const cancelled = nextDates(
    upcoming.filter((e) => e.cancelled),
    now,
  )
  return upcoming.filter((e) => {
    if (e.series === undefined) return true
    const next = takingPlace.get(e.series)
    if (!e.cancelled) return e === next
    return e === cancelled.get(e.series) && (!next || startOfTodayBerlin(e.date) <= startOfTodayBerlin(next.date))
  })
}

/**
 * The start page's event list: the next `limit` events, soonest first.
 * - One place is kept for the next one-off event that takes place, which
 *   regular dates would otherwise keep out of sight (Falk, 2026-12-25).
 * - A cancelled date of a series and the one that follows it are shown
 *   together; for lack of room the last single event makes way, and without one
 *   only the date that takes place is shown (Falk, 2026-12-26).
 */
export function startPageList<T extends Turn>(events: T[], now: Date, limit: number): T[] {
  const upcoming = nextPerSeries(events, now)
  const oneOff = upcoming.find((e) => e.series === undefined && !e.cancelled)
  const together = (e: T) => (e.series === undefined ? [e] : upcoming.filter((other) => other.series === e.series))

  const shown = new Set<T>(oneOff ? [oneOff] : [])
  for (const e of upcoming) {
    if (shown.size >= limit) break
    if (shown.has(e)) continue
    let group = together(e)
    if (shown.size + group.length > limit) {
      const single = [...shown].reverse().find((s) => s !== oneOff && together(s).length === 1)
      if (single) shown.delete(single)
      else if (e.cancelled) continue
      else group = [e]
    }
    for (const member of group) shown.add(member)
  }
  return upcoming.filter((e) => shown.has(e))
}
