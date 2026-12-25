import { resolveEventTimes, startOfTodayBerlin } from '@/lib/eventTime'

/** What an event needs to take its turn on the start page. */
export type Turn = {
  date: Date
  endDate?: string | null
  time?: string | null
  /** Same number = same series. Only counts within one list; not the CMS id. Unset for one-off events. */
  series?: number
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

/**
 * What is still to come at `now`, each series only with its next date (S5.40). Like everywhere on the site an event counts
 * as upcoming for its whole Berlin day. Keeps the given order.
 */
export function nextPerSeries<T extends Turn>(events: T[], now: Date): T[] {
  const today = startOfTodayBerlin(now).getTime()
  const upcoming = events.filter((e) => e.date.getTime() >= today)

  const next = new Map<number, T>()
  for (const e of upcoming) {
    if (e.series === undefined) continue
    const best = next.get(e.series)
    if (!best || comesFirst(e, best, now)) next.set(e.series, e)
  }
  return upcoming.filter((e) => e.series === undefined || next.get(e.series) === e)
}

/**
 * The start page's event list: the next `limit` events, soonest first. If those
 * are all series dates, the last place goes to the next one-off event, which
 * regular dates would otherwise keep out of sight (Falk, 2026-12-25).
 */
export function startPageList<T extends Turn>(events: T[], now: Date, limit: number): T[] {
  const upcoming = nextPerSeries(events, now)
  const shown = upcoming.slice(0, limit)
  const oneOff = upcoming.find((e) => e.series === undefined)
  return oneOff && !shown.includes(oneOff) ? [...shown.slice(0, -1), oneOff] : shown
}
