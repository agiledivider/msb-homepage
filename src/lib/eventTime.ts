/**
 * Resolves an event's calendar times for the iCal feed.
 *
 * The stored `date`/`endDate` only supply the **day** — the wall-clock **time**
 * comes from the free-text `timeLabel` (e.g. "ab 10", "10–14", "14:00"). Days are
 * read in Europe/Berlin so an evening event doesn't slip to the previous day, and
 * timed events are converted to a real UTC instant (accounting for CET/CEST).
 *
 *   "ab 10" / "14:00"  → timed, 2 h default duration
 *   "10–14" / "19–21"  → timed range
 *   "ganztägig" / none → all-day (VALUE=DATE)
 */

/** The one timezone the whole site reasons about — day-only dates are Berlin days. */
export const BERLIN_TZ = 'Europe/Berlin'
const TZ = BERLIN_TZ
/** Default length for a single start time ("ab 10", "14:00"). */
export const DEFAULT_DURATION_MS = 2 * 60 * 60 * 1000

type HM = { h: number; m: number }
type TimeSpec = { allDay: true } | { allDay: false; start: HM; end: HM | null }

/**
 * Human-readable time for display in the UI: the event's `timeLabel` verbatim
 * (e.g. "ab 10", "10–14"), or "ganztägig" when no time is set. The stored
 * `date` is day-only, so its time-of-day must never be shown.
 */
export const eventTimeText = (timeLabel?: string | null) => timeLabel?.trim() || 'ganztägig'

/** Words that force an all-day event regardless of any digits present. */
const ALL_DAY_RE = /ganztä|ganztag|all[\s-]?day|whole\s?day/i

/**
 * Parse a `timeLabel` into a time spec. Returns all-day when empty, an all-day
 * keyword, or no parseable time token; a range when two times are present; a
 * single start (end = null → default duration) otherwise.
 */
export function parseTimeLabel(label?: string | null): TimeSpec {
  const s = (label ?? '').trim()
  if (!s || ALL_DAY_RE.test(s)) return { allDay: true }

  const tokens = [...s.matchAll(/(\d{1,2})(?::(\d{2}))?/g)]
    .map((m) => ({ h: Number(m[1]), m: m[2] ? Number(m[2]) : 0 }))
    .filter((t) => t.h <= 23 && t.m <= 59)

  if (tokens.length === 0) return { allDay: true }
  if (tokens.length >= 2) return { allDay: false, start: tokens[0], end: tokens[1] }
  return { allDay: false, start: tokens[0], end: null }
}

type YMD = { y: number; m: number; d: number }

const BERLIN_CLOCK = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
})

/** What calendar and clock in Europe/Berlin show at an instant. */
function berlinClock(date: Date): YMD & { h: number; min: number } {
  const parts = BERLIN_CLOCK.formatToParts(date)
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0)
  return { y: get('year'), m: get('month'), d: get('day'), h: get('hour'), min: get('minute') }
}

/** Calendar Y/M/D of an instant as seen in Europe/Berlin. */
function berlinYMD(date: Date): YMD {
  const { y, m, d } = berlinClock(date)
  return { y, m, d }
}

/** Milliseconds Europe/Berlin is ahead of UTC at the given instant (CET +1h / CEST +2h). */
function berlinOffsetMs(ms: number): number {
  const { y, m, d, h, min } = berlinClock(new Date(ms))
  return Date.UTC(y, m - 1, d, h, min) - Math.floor(ms / 60_000) * 60_000
}

/**
 * Convert a Berlin wall-clock (y/m/d h:min) to the matching absolute UTC instant.
 * The hour skipped in spring counts on from before the change (2:30 → 3:30); of
 * the hour that comes twice in autumn, the second one is meant.
 */
function berlinWallClockToUTC({ y, m, d }: YMD, { h, m: min }: HM): Date {
  const guess = Date.UTC(y, m - 1, d, h, min)
  // the offset may change between the guess and the real instant, so look it up once more there
  return new Date(guess - berlinOffsetMs(guess - berlinOffsetMs(guess)))
}

/**
 * Date pickers show and return the browser's own time. These two swap it for the
 * Berlin clock: a Date whose local fields read like the Berlin time, and back.
 */
export function toPickerDate(iso: string): Date {
  const { y, m, d, h, min } = berlinClock(new Date(iso))
  return new Date(y, m - 1, d, h, min)
}
export const fromPickerDate = (picked: Date): string =>
  berlinWallClockToUTC(
    { y: picked.getFullYear(), m: picked.getMonth() + 1, d: picked.getDate() },
    { h: picked.getHours(), m: picked.getMinutes() },
  ).toISOString()

const pad = (n: number) => String(n).padStart(2, '0')
/** Format Y/M/D as an iCal DATE value: YYYYMMDD. */
const fmtDate = ({ y, m, d }: YMD) => `${y}${pad(m)}${pad(d)}`
/** The day after a Y/M/D (handles month/year rollover) — used for exclusive DTEND. */
function nextDay({ y, m, d }: YMD): YMD {
  const t = new Date(Date.UTC(y, m - 1, d + 1))
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() }
}

/**
 * The UTC instant of **Berlin 00:00 today** — the single cutoff that splits
 * day-only events into "upcoming" vs "past".
 *
 * `date` is day-anchored (stored at noon UTC by the dayOnly picker), so it must
 * be compared against the start of the Berlin day, NOT the current instant.
 * Comparing against `now` makes an event on its own day flip to "past" the
 * moment its stored instant (early afternoon Berlin) passes — dropping it from
 * the events list and homepage, and surfacing it in the archive before it has
 * happened. Using this cutoff keeps every event visible for its whole Berlin day.
 */
export function startOfTodayBerlin(now: Date = new Date()): Date {
  return berlinWallClockToUTC(berlinYMD(now), { h: 0, m: 0 })
}

/** Over at `now`: its last day in Berlin has ended. An event of several days isn't over while it runs. */
export function isPastEvent({ date, endDate }: { date: string; endDate?: string | null }, now: Date): boolean {
  const lastDay = Math.max(Date.parse(date), endDate ? Date.parse(endDate) : 0)
  return lastDay < startOfTodayBerlin(now).getTime()
}

/** The Berlin clock with its distance to UTC: "2027-01-12T18:00:00+01:00". */
export function berlinIso(date: Date): string {
  const { y, m, d, h, min } = berlinClock(date)
  const offsetHours = berlinOffsetMs(date.getTime()) / 3_600_000
  return `${y}-${pad(m)}-${pad(d)}T${pad(h)}:${pad(min)}:00+${pad(offsetHours)}:00`
}

/** The Berlin day an instant falls on: "2027-01-12". */
export const berlinDay = (date: Date): string => berlinIso(date).slice(0, 10)

/** The most recent `hour`:00 on the Berlin clock, at or before `now`. */
export function lastBerlinHour(hour: number, now: Date): Date {
  const today = berlinYMD(now)
  const at = berlinWallClockToUTC(today, { h: hour, m: 0 })
  return at.getTime() <= now.getTime() ? at : berlinWallClockToUTC({ ...today, d: today.d - 1 }, { h: hour, m: 0 })
}

const berlinTimeFmt = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short', timeZone: TZ })
/** "25.12.2026, 03:10 Uhr", for texts in the CMS. */
export const berlinTime = (iso: string): string => `${berlinTimeFmt.format(new Date(iso))} Uhr`

/** "3.1. um 08:00 Uhr", with the year when it isn't this one ("3.1.2027 um 08:00 Uhr"). */
export function berlinMoment(iso: string, now: Date = new Date()): string {
  const { y, m, d, h, min } = berlinClock(new Date(iso))
  return `${d}.${m}.${y === berlinYMD(now).y ? '' : y} um ${pad(h)}:${pad(min)} Uhr`
}

/**
 * UTC instants bounding a Berlin calendar month `[start, end)` for the 1-based
 * `year`/`month`. Used by the calendar query so month membership is decided in
 * Berlin regardless of the server's timezone.
 */
export function berlinMonthRange(year: number, month: number): { start: Date; end: Date } {
  const start = berlinWallClockToUTC({ y: year, m: month, d: 1 }, { h: 0, m: 0 })
  const nextYear = month === 12 ? year + 1 : year
  const nextMonth = month === 12 ? 1 : month + 1
  const end = berlinWallClockToUTC({ y: nextYear, m: nextMonth, d: 1 }, { h: 0, m: 0 })
  return { start, end }
}

export type ResolvedTimes =
  | { allDay: true; startDate: string; endDate: string } // YYYYMMDD, endDate exclusive
  // endStated: the end is what the editor wrote, not the default duration
  | { allDay: false; start: Date; end: Date; endStated: boolean }

/** Combine the stored day(s) with the timeLabel into concrete feed times. */
export function resolveEventTimes(
  dateISO: string,
  endDateISO: string | null | undefined,
  timeLabel: string | null | undefined,
): ResolvedTimes {
  const spec = parseTimeLabel(timeLabel)
  const startDay = berlinYMD(new Date(dateISO))
  const endDay = endDateISO ? berlinYMD(new Date(endDateISO)) : startDay

  if (spec.allDay) {
    return { allDay: true, startDate: fmtDate(startDay), endDate: fmtDate(nextDay(endDay)) }
  }

  const start = berlinWallClockToUTC(startDay, spec.start)
  const stated = spec.end && berlinWallClockToUTC(endDay, spec.end)
  // Guard against an end that isn't after the start (e.g. a malformed range).
  if (stated && stated.getTime() > start.getTime()) return { allDay: false, start, end: stated, endStated: true }
  return { allDay: false, start, end: new Date(start.getTime() + DEFAULT_DURATION_MS), endStated: false }
}
