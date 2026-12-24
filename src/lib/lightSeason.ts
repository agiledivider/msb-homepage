import { BERLIN_TZ } from './eventTime'

const berlinDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: BERLIN_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

/** The first Advent Sunday as "YYYY-MM-DD": three weeks before the last Sunday before 25 December. */
export function firstAdvent(year: number): string {
  const christmas = new Date(Date.UTC(year, 11, 25))
  const daysSinceFourthAdvent = christmas.getUTCDay() || 7
  return new Date(Date.UTC(year, 11, 25 - daysSinceFourthAdvent - 21)).toISOString().slice(0, 10)
}

/**
 * Whether the photo line on the start page wears its Christmas lights: every
 * year from the first Advent to 6 January, both included, in Berlin days
 * (Falk, 2026-12-24).
 */
export function isLightSeason(now: Date): boolean {
  const today = berlinDay.format(now)
  return today.slice(5) <= '01-06' || today >= firstAdvent(Number(today.slice(0, 4)))
}
