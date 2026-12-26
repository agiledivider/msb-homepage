/** Dates in the CMS are entered and shown in German time, whatever the browser's zone, also across the clock change. */
import { afterEach, describe, expect, it } from 'vitest'
import { berlinMoment, fromPickerDate, toPickerDate } from '@/lib/eventTime'

const zone = process.env.TZ
afterEach(() => {
  if (zone === undefined) delete process.env.TZ
  else process.env.TZ = zone
})

/** The clock change is on 28 March and 31 October 2027, both at 01:00 UTC. */
const TIMES = [
  ['winter', [2027, 0, 3, 8, 0], '2027-01-03T07:00:00.000Z'],
  ['summer', [2027, 6, 3, 8, 0], '2027-07-03T06:00:00.000Z'],
  ['just before the clocks go forward', [2027, 2, 28, 1, 45], '2027-03-28T00:45:00.000Z'],
  ['just after the clocks go forward', [2027, 2, 28, 3, 15], '2027-03-28T01:15:00.000Z'],
  ['before the clocks go back', [2027, 9, 31, 1, 45], '2027-10-30T23:45:00.000Z'],
  ['after the clocks go back', [2027, 9, 31, 3, 15], '2027-10-31T02:15:00.000Z'],
  ['New Year’s Eve', [2026, 11, 31, 23, 45], '2026-12-31T22:45:00.000Z'],
] as const

describe.each(['Europe/Berlin', 'UTC', 'Asia/Tokyo', 'America/Los_Angeles'])('with the browser in %s', (tz) => {
  it.each(TIMES)('a date picked in %s is that time in Berlin, and reads the same again', (_name, picked, iso) => {
    process.env.TZ = tz
    const [y, m, d, h, min] = picked

    expect(fromPickerDate(new Date(y, m, d, h, min))).toBe(iso)
    const shown = toPickerDate(iso)
    expect([shown.getFullYear(), shown.getMonth(), shown.getDate(), shown.getHours(), shown.getMinutes()]).toEqual([
      ...picked,
    ])
  })
})

describe('times the clock change makes special', () => {
  it('an hour that is skipped counts on from before the change', () => {
    process.env.TZ = 'UTC'
    expect(fromPickerDate(new Date(2027, 2, 28, 2, 30))).toBe('2027-03-28T01:30:00.000Z') // 3:30 summer time
  })

  it('an hour that comes twice means the second one', () => {
    process.env.TZ = 'UTC'
    expect(fromPickerDate(new Date(2027, 9, 31, 2, 30))).toBe('2027-10-31T01:30:00.000Z') // winter time
  })
})

describe('the time in a sentence', () => {
  const now = new Date('2026-12-31T23:30:00.000Z') // already 2027 in Berlin

  it.each([
    ['2027-01-03T07:00:00.000Z', '3.1. um 08:00 Uhr'],
    ['2027-07-03T06:05:00.000Z', '3.7. um 08:05 Uhr'],
    ['2028-01-01T00:00:00.000Z', '1.1.2028 um 01:00 Uhr'],
  ])('%s', (iso, text) => {
    expect(berlinMoment(iso, now)).toBe(text)
  })
})
