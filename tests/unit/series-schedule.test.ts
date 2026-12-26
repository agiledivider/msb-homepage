/**
 * S5.38: the days a series' rhythm falls on, the rhythm line, and how the CMS
 * fields become a rule. Pure; days are Berlin calendar days.
 */
import { describe, expect, it } from 'vitest'
import {
  addMonths,
  berlinDay,
  plannedDays,
  rhythmText,
  ruleDays,
  type Schedule,
  scheduleFrom,
} from '@/lib/seriesSchedule'
import { elementAt } from '../helpers/elementAt'

describe('ruleDays', () => {
  it.each<[string, Schedule, string, string, string[]]>([
    [
      'every Tuesday',
      { kind: 'weekly', weekday: 2 },
      '2026-12-19',
      '2027-01-12',
      ['2026-12-22', '2026-12-29', '2027-01-05', '2027-01-12'],
    ],
    [
      'weekly from a start date',
      { kind: 'weekly', weekday: 2, startDate: '2027-01-01' },
      '2026-12-19',
      '2027-01-12',
      ['2027-01-05', '2027-01-12'],
    ],
    [
      'every 2 weeks from the first date',
      { kind: 'everyNWeeks', interval: 2, startDate: '2026-12-01' },
      '2026-12-19',
      '2027-01-31',
      ['2026-12-29', '2027-01-12', '2027-01-26'],
    ],
    [
      'every 2 weeks, first date still ahead',
      { kind: 'everyNWeeks', interval: 2, startDate: '2027-01-05' },
      '2026-12-19',
      '2027-01-31',
      ['2027-01-05', '2027-01-19'],
    ],
    [
      'first Sunday of the month',
      { kind: 'nthWeekday', nth: 1, weekday: 7 },
      '2026-12-01',
      '2027-03-31',
      ['2026-12-06', '2027-01-03', '2027-02-07', '2027-03-07'],
    ],
    [
      'third Tuesday of the month',
      { kind: 'nthWeekday', nth: 3, weekday: 2 },
      '2026-12-19',
      '2027-03-19',
      ['2027-01-19', '2027-02-16', '2027-03-16'],
    ],
    [
      'last Friday of the month',
      { kind: 'nthWeekday', nth: -1, weekday: 5 },
      '2027-01-01',
      '2027-03-31',
      ['2027-01-29', '2027-02-26', '2027-03-26'],
    ],
    [
      'the 15th of each month',
      { kind: 'dayOfMonth', dayOfMonth: 15 },
      '2026-12-19',
      '2027-03-19',
      ['2027-01-15', '2027-02-15', '2027-03-15'],
    ],
    [
      'the 31st skips short months',
      { kind: 'dayOfMonth', dayOfMonth: 31 },
      '2027-01-01',
      '2027-05-31',
      ['2027-01-31', '2027-03-31', '2027-05-31'],
    ],
    [
      'the 29th of February only in a leap year',
      { kind: 'dayOfMonth', dayOfMonth: 29 },
      '2028-02-01',
      '2028-02-29',
      ['2028-02-29'],
    ],
    ['no rule', { kind: 'none' }, '2027-01-01', '2027-12-31', []],
  ])('%s', (_name, schedule, from, to, expected) => {
    expect(ruleDays(schedule, from, to)).toEqual(expected)
  })

  it('keeps the weekday across the DST change', () => {
    const days = ruleDays({ kind: 'weekly', weekday: 2 }, '2027-03-20', '2027-04-06')
    expect(days).toEqual(['2027-03-23', '2027-03-30', '2027-04-06'])
  })

  it('stays inside the window and steps by whole weeks for any interval', () => {
    for (const interval of [1, 2, 3, 4, 6]) {
      const days = ruleDays({ kind: 'everyNWeeks', interval, startDate: '2026-01-06' }, '2026-12-19', '2027-06-30')
      for (const d of days) expect(d >= '2026-12-19' && d <= '2027-06-30').toBe(true)
      for (const [i, day] of days.slice(1).entries()) {
        const gap = (Date.parse(day) - Date.parse(elementAt(days, i))) / 86_400_000
        expect(gap).toBe(7 * interval)
      }
    }
  })
})

describe('plannedDays', () => {
  const weekly: Schedule = { kind: 'weekly', weekday: 2 }
  const window = { from: '2026-12-19', to: '2027-01-12' }

  it('adds extra days inside the window, once', () => {
    expect(plannedDays(weekly, { ...window, extra: ['2026-12-23', '2026-12-22', '2027-03-01'] })).toEqual([
      '2026-12-22',
      '2026-12-23',
      '2026-12-29',
      '2027-01-05',
      '2027-01-12',
    ])
  })

  it('leaves out pauses (both ends included) and skipped days', () => {
    expect(
      plannedDays(weekly, {
        ...window,
        pauses: [{ from: '2026-12-22', to: '2026-12-29' }],
        skipped: ['2027-01-12'],
      }),
    ).toEqual(['2027-01-05'])
  })

  it('keeps an extra day inside a pause: it was added on purpose', () => {
    expect(
      plannedDays(weekly, { ...window, extra: ['2026-12-23'], pauses: [{ from: '2026-12-20', to: '2026-12-31' }] }),
    ).toEqual(['2026-12-23', '2027-01-05', '2027-01-12'])
  })

  it('creates nothing without a rule, extra days included', () => {
    expect(plannedDays({ kind: 'none' }, { ...window, extra: ['2026-12-23'] })).toEqual([])
  })
})

describe('rhythmText', () => {
  it.each<[Schedule, string | null, string | null]>([
    [{ kind: 'weekly', weekday: 2 }, '18–21', 'jeden Dienstag, 18–21 Uhr'],
    [{ kind: 'nthWeekday', nth: 1, weekday: 7 }, '10–14', 'jeden 1. Sonntag im Monat, 10–14 Uhr'],
    [{ kind: 'nthWeekday', nth: -1, weekday: 5 }, null, 'jeden letzten Freitag im Monat'],
    [{ kind: 'everyNWeeks', interval: 2, startDate: '2026-12-01' }, 'ab 18', 'alle 2 Wochen dienstags, ab 18 Uhr'],
    [{ kind: 'dayOfMonth', dayOfMonth: 15 }, 'ganztägig', 'jeden 15. im Monat, ganztägig'],
    [{ kind: 'none' }, '18–21', null],
  ])('%j → %s', (schedule, time, expected) => {
    expect(rhythmText(schedule, time)).toBe(expected)
  })

  it('says nothing about a rhythm whose first date is no real day', () => {
    expect(rhythmText({ kind: 'everyNWeeks', interval: 2, startDate: '2027-13-45' })).toBeNull()
  })
})

describe('scheduleFrom (CMS fields)', () => {
  it('reads select values given as strings', () => {
    expect(scheduleFrom({ kind: 'nthWeekday', nth: '-1', weekday: '5' })).toEqual({
      kind: 'nthWeekday',
      nth: -1,
      weekday: 5,
      startDate: undefined,
    })
  })

  it('reads a stored date as its Berlin day', () => {
    expect(scheduleFrom({ kind: 'everyNWeeks', interval: 2, startDate: '2026-11-30T23:00:00.000Z' })).toEqual({
      kind: 'everyNWeeks',
      interval: 2,
      startDate: '2026-12-01',
    })
  })

  it.each([
    ['nothing', undefined],
    ['weekly without a weekday', { kind: 'weekly' }],
    ['every n weeks without a first date', { kind: 'everyNWeeks', interval: 2 }],
    ['an unknown kind', { kind: 'daily', weekday: 1 }],
    ['a weekday out of range', { kind: 'weekly', weekday: 9 }],
  ])('treats %s as no rule', (_name, raw) => {
    expect(scheduleFrom(raw)).toEqual({ kind: 'none' })
  })
})

describe('day helpers', () => {
  it('clamps to the end of a shorter month', () => {
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28')
    expect(addMonths('2026-12-19', 3)).toBe('2027-03-19')
  })

  it('takes the Berlin day, not the UTC day', () => {
    expect(berlinDay(new Date('2026-12-19T23:30:00.000Z'))).toBe('2026-12-20')
    expect(berlinDay(new Date('2027-07-01T21:59:00.000Z'))).toBe('2027-07-01')
  })
})
