import { z } from 'zod'
import { BERLIN_TZ } from './eventTime'

/**
 * The rhythm of a recurring series (S5.38) and the days it falls on. Pure:
 * days are Berlin calendar days as `YYYY-MM-DD` strings, no clock inside.
 */

export const SCHEDULE_KINDS = ['none', 'weekly', 'everyNWeeks', 'nthWeekday', 'dayOfMonth'] as const
export type ScheduleKind = (typeof SCHEDULE_KINDS)[number]

/** ISO weekday: 1 = Monday … 7 = Sunday. */
export const WEEKDAYS = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'] as const

/** The nth weekday of a month; -1 is the last one. */
export const NTHS = [1, 2, 3, 4, -1] as const

export type Day = string

export type Schedule =
  | { kind: 'none' }
  | { kind: 'weekly'; weekday: number; startDate?: Day }
  | { kind: 'everyNWeeks'; interval: number; startDate: Day }
  | { kind: 'nthWeekday'; nth: number; weekday: number; startDate?: Day }
  | { kind: 'dayOfMonth'; dayOfMonth: number; startDate?: Day }

export type Pause = { from: Day; to: Day }

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/
const MS_PER_DAY = 86_400_000

/** A day as a UTC noon instant, so adding days never crosses a DST edge. */
const toDate = (day: Day) => new Date(`${day}T12:00:00.000Z`)
const fromDate = (d: Date): Day => d.toISOString().slice(0, 10)
export const addDays = (day: Day, n: number): Day => fromDate(new Date(toDate(day).getTime() + n * MS_PER_DAY))
/** ISO weekday of a day (1 = Monday). */
const isoWeekday = (day: Day) => ((toDate(day).getUTCDay() + 6) % 7) + 1

/** The same day `n` months later, clamped to the month's end (31 Jan + 1 → 28/29 Feb). */
export function addMonths(day: Day, n: number): Day {
  const start = toDate(day)
  const first = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + n, 1, 12))
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0, 12)).getUTCDate()
  first.setUTCDate(Math.min(start.getUTCDate(), last))
  return fromDate(first)
}

/** The Berlin calendar day of an instant. */
export function berlinDay(instant: Date): Day {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: BERLIN_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(instant)
}

/** Months (first days) touching [from, to]. */
function monthsBetween(from: Day, to: Day): Day[] {
  const out: Day[] = []
  for (let m = `${from.slice(0, 7)}-01`; m <= to; m = addMonths(m, 1)) out.push(m)
  return out
}

function nthWeekdayOfMonth(monthStart: Day, nth: number, weekday: number): Day | undefined {
  if (nth === -1) {
    let day = addDays(addMonths(monthStart, 1), -1)
    while (isoWeekday(day) !== weekday) day = addDays(day, -1)
    return day
  }
  let day = monthStart
  while (isoWeekday(day) !== weekday) day = addDays(day, 1)
  day = addDays(day, 7 * (nth - 1))
  return day.slice(0, 7) === monthStart.slice(0, 7) ? day : undefined
}

/** The rule's own days in [from, to], ascending; nothing for "none". */
export function ruleDays(s: Schedule, from: Day, to: Day): Day[] {
  if (from > to) return []
  const start = 'startDate' in s && s.startDate && s.startDate > from ? s.startDate : from
  switch (s.kind) {
    case 'none':
      return []
    case 'weekly': {
      let day = start
      while (isoWeekday(day) !== s.weekday) day = addDays(day, 1)
      const out: Day[] = []
      for (; day <= to; day = addDays(day, 7)) out.push(day)
      return out
    }
    case 'everyNWeeks': {
      const step = 7 * s.interval
      const behind = Math.max(0, Math.ceil((toDate(from).getTime() - toDate(s.startDate).getTime()) / MS_PER_DAY))
      let day = addDays(s.startDate, Math.ceil(behind / step) * step)
      const out: Day[] = []
      for (; day <= to; day = addDays(day, step)) out.push(day)
      return out
    }
    case 'nthWeekday':
      return monthsBetween(start, to).flatMap((m) => {
        const day = nthWeekdayOfMonth(m, s.nth, s.weekday)
        return day && day >= start && day <= to ? [day] : []
      })
    case 'dayOfMonth':
      return monthsBetween(start, to).flatMap((m) => {
        // a month without that day (31 April) has no date that month
        if (s.dayOfMonth > Number(addDays(addMonths(m, 1), -1).slice(8))) return []
        const day = `${m.slice(0, 8)}${String(s.dayOfMonth).padStart(2, '0')}`
        return day >= start && day <= to ? [day] : []
      })
    default:
      return s satisfies never
  }
}

/**
 * Every day the series should have a date on in [from, to]: the rule's days
 * outside pauses, plus extra days (an extra day is deliberate, so it wins over
 * a pause), without skipped days. Sorted, no duplicates.
 */
export function plannedDays(
  s: Schedule,
  {
    from,
    to,
    extra = [],
    pauses = [],
    skipped = [],
  }: {
    from: Day
    to: Day
    extra?: Day[]
    pauses?: Pause[]
    skipped?: Day[]
  },
): Day[] {
  if (s.kind === 'none') return []
  const skip = new Set(skipped)
  const paused = (day: Day) => pauses.some((p) => p.from <= day && day <= p.to)
  const inWindow = (day: Day) => from <= day && day <= to
  const days = new Set([...ruleDays(s, from, to).filter((d) => !paused(d)), ...extra.filter(inWindow)])
  return [...days].filter((d) => !skip.has(d)).sort()
}

/** "jeden Dienstag", "jeden 1. Sonntag im Monat", "alle 2 Wochen dienstags", "jeden 15. im Monat". */
export function rhythmText(s: Schedule, timeLabel?: string | null): string | null {
  const wd = (n: number) => WEEKDAYS[n - 1]
  const rule = (() => {
    switch (s.kind) {
      case 'none':
        return null
      case 'weekly':
        return `jeden ${wd(s.weekday)}`
      case 'everyNWeeks': {
        const day = wd(isoWeekday(s.startDate)) // none when the start is no real day, like 2027-13-45
        return day ? `alle ${s.interval} Wochen ${day.toLowerCase()}s` : null
      }
      case 'nthWeekday':
        return s.nth === -1 ? `jeden letzten ${wd(s.weekday)} im Monat` : `jeden ${s.nth}. ${wd(s.weekday)} im Monat`
      case 'dayOfMonth':
        return `jeden ${s.dayOfMonth}. im Monat`
      default:
        return s satisfies never
    }
  })()
  if (!rule) return null
  const time = timeLabel?.trim()
  return time ? `${rule}, ${/\d$/.test(time) ? `${time} Uhr` : time}` : rule
}

/** A stored day value (date field: ISO string) as a day, or undefined. */
export function asDay(value: unknown): Day | undefined {
  if (typeof value !== 'string') return undefined
  const day = DAY_RE.test(value) ? value : berlinDay(new Date(value))
  return DAY_RE.test(day) ? day : undefined
}

const num = (v: unknown) => (v === null || v === undefined || v === '' ? undefined : Number(v))
const RawSchedule = z.object({
  kind: z.enum(SCHEDULE_KINDS).nullish(),
  weekday: z.preprocess(num, z.number().int().min(1).max(7).optional()),
  nth: z.preprocess(
    num,
    z
      .number()
      .refine((n) => (NTHS as readonly number[]).includes(n))
      .optional(),
  ),
  interval: z.preprocess(num, z.number().int().min(1).max(52).optional()),
  dayOfMonth: z.preprocess(num, z.number().int().min(1).max(31).optional()),
  startDate: z.unknown().optional(),
})

/**
 * The series' CMS fields as a Schedule. Anything incomplete or invalid (a
 * weekly rule without a weekday, every n weeks without a first date) counts
 * as no rule, so a half-filled form never creates wrong dates.
 */
export function scheduleFrom(raw: unknown): Schedule {
  const parsed = RawSchedule.safeParse(raw ?? {})
  if (!parsed.success) return { kind: 'none' }
  const { kind, weekday, nth, interval, dayOfMonth } = parsed.data
  const startDate = asDay(parsed.data.startDate)
  switch (kind ?? 'none') {
    case 'weekly':
      return weekday ? { kind: 'weekly', weekday, startDate } : { kind: 'none' }
    case 'everyNWeeks':
      return interval && startDate ? { kind: 'everyNWeeks', interval, startDate } : { kind: 'none' }
    case 'nthWeekday':
      return nth && weekday ? { kind: 'nthWeekday', nth, weekday, startDate } : { kind: 'none' }
    case 'dayOfMonth':
      return dayOfMonth ? { kind: 'dayOfMonth', dayOfMonth, startDate } : { kind: 'none' }
    default:
      return { kind: 'none' }
  }
}
