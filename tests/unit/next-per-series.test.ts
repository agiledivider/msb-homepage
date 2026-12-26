/** S5.40: the start page's event list shows a series only with its next date, one-off events all. */
import { describe, expect, it } from 'vitest'
import { nextPerSeries, startPageList, type Turn } from '@/lib/nextPerSeries'

type Row = Turn & { name: string }
/** An event on a Berlin day, stored at noon UTC like the CMS does. */
const on = (day: string, name: string, overrides: Partial<Turn> = {}): Row => ({
  name,
  date: new Date(`${day}T12:00:00Z`),
  time: '18–21',
  ...overrides,
})
const off = (row: Row): Row => ({ ...row, cancelled: true })
const weekly: [Row, Row, Row] = [
  on('2027-01-05', 'Tür 1', { series: 1 }),
  on('2027-01-12', 'Tür 2', { series: 1 }),
  on('2027-01-19', 'Tür 3', { series: 1 }),
]
const sameDay: [Row, Row, Row] = [
  on('2027-01-05', 'abends', { series: 1, time: '18–20' }),
  on('2027-01-05', 'morgens', { series: 1, time: '10–12' }),
  on('2027-01-12', 'nächste Woche', { series: 1, time: '10–12' }),
]

const cases: { what: string; events: Row[]; now: string; shown: string[] }[] = [
  { what: 'nothing', events: [], now: '2027-01-01T10:00:00Z', shown: [] },
  {
    what: 'the next date of each series next to every one-off event, in the given order',
    events: [
      on('2027-01-04', 'LAN-Party'),
      weekly[0],
      on('2027-01-06', 'Strickabend', { series: 2 }),
      weekly[1],
      on('2027-01-12', 'CNC-Kurs'),
      on('2027-01-13', 'Strickabend 2', { series: 2 }),
      on('2027-01-14', 'CNC-Kurs'),
    ],
    now: '2027-01-01T10:00:00Z',
    shown: ['LAN-Party', 'Tür 1', 'Strickabend', 'CNC-Kurs', 'CNC-Kurs'],
  },
  {
    what: 'a date for its whole Berlin day, even after its end',
    events: weekly,
    now: '2027-01-05T22:59:00Z',
    shown: ['Tür 1'],
  },
  { what: 'the following date from midnight on', events: weekly, now: '2027-01-05T23:00:00Z', shown: ['Tür 2'] },
  { what: 'the following date in a weeks-old bundle', events: weekly, now: '2027-01-15T10:00:00Z', shown: ['Tür 3'] },
  { what: 'no series whose dates are all over', events: weekly, now: '2027-03-01T10:00:00Z', shown: [] },
  { what: 'the earlier of two on one day', events: sameDay, now: '2027-01-05T08:00:00Z', shown: ['morgens'] },
  { what: 'the later one once the earlier is over', events: sameDay, now: '2027-01-05T11:00:00Z', shown: ['abends'] },
  {
    what: 'one of two with the same start',
    events: [on('2027-01-05', 'Raum A', { series: 1 }), on('2027-01-05', 'Raum B', { series: 1 })],
    now: '2027-01-05T08:00:00Z',
    shown: ['Raum A'],
  },
  {
    what: 'an all-day date as not over before its day is',
    events: [
      on('2027-01-05', 'abends', { series: 1 }),
      on('2027-01-05', 'ganztägig', { series: 1, time: null }),
      on('2027-01-06', 'morgen', { series: 1 }),
    ],
    now: '2027-01-05T16:00:00Z',
    shown: ['ganztägig'],
  },
  {
    what: 'a date over several days as not over after its first evening',
    events: [
      on('2027-01-05', 'Camp', { series: 1, time: '10–12', endDate: '2027-01-07T12:00:00Z' }),
      on('2027-01-05', 'Abend', { series: 1 }),
    ],
    now: '2027-01-05T12:00:00Z',
    shown: ['Camp'],
  },
  // Clocks go forward on 28 March 2027: Berlin midnight moves from 23:00 to 22:00 UTC.
  ...(
    [
      ['2027-03-27T22:59:00Z', 'Samstag'],
      ['2027-03-27T23:00:00Z', 'Sonntag'],
      ['2027-03-28T21:59:00Z', 'Sonntag'],
      ['2027-03-28T22:00:00Z', 'Montag'],
    ] as const
  ).map(([now, day]) => ({
    what: `${day} at ${now}, when the clocks change`,
    events: [
      on('2027-03-27', 'Samstag', { series: 1 }),
      on('2027-03-28', 'Sonntag', { series: 1 }),
      on('2027-03-29', 'Montag', { series: 1 }),
    ],
    now,
    shown: [day],
  })),
  {
    what: 'the later date by summer time on the day the clocks change',
    events: [
      on('2027-03-28', 'morgens', { series: 1, time: '10–12' }),
      on('2027-03-28', 'abends', { series: 1, time: '18–20' }),
    ],
    now: '2027-03-28T10:00:00Z', // 12:00 in Berlin
    shown: ['abends'],
  },
  // S5.34: cancelled dates.
  {
    what: 'a cancelled next date together with the one after it',
    events: [off(weekly[0]), weekly[1], weekly[2]],
    now: '2027-01-01T10:00:00Z',
    shown: ['Tür 1', 'Tür 2'],
  },
  {
    what: 'a cancelled date until its Berlin day is over',
    events: [off(weekly[0]), weekly[1]],
    now: '2027-01-05T22:59:00Z',
    shown: ['Tür 1', 'Tür 2'],
  },
  {
    what: 'no cancelled date from midnight on',
    events: [off(weekly[0]), weekly[1]],
    now: '2027-01-05T23:00:00Z',
    shown: ['Tür 2'],
  },
  {
    what: 'of several cancelled in a row only the next one',
    events: [off(weekly[0]), off(weekly[1]), weekly[2]],
    now: '2027-01-01T10:00:00Z',
    shown: ['Tür 1', 'Tür 3'],
  },
  {
    what: 'no cancelled date behind the next one that takes place',
    events: [weekly[0], off(weekly[1]), weekly[2]],
    now: '2027-01-01T10:00:00Z',
    shown: ['Tür 1'],
  },
  {
    what: 'the next cancelled date when no other follows',
    events: [off(weekly[0]), off(weekly[1])],
    now: '2027-01-01T10:00:00Z',
    shown: ['Tür 1'],
  },
  {
    what: 'a cancelled morning all day, next to the evening that takes place',
    events: [off(sameDay[1]), sameDay[0], sameDay[2]],
    now: '2027-01-05T15:00:00Z',
    shown: ['morgens', 'abends'],
  },
  {
    what: 'every cancelled one-off event',
    events: [off(on('2027-01-04', 'LAN-Party')), off(on('2027-01-05', 'CNC-Kurs'))],
    now: '2027-01-01T10:00:00Z',
    shown: ['LAN-Party', 'CNC-Kurs'],
  },
  ...(
    [
      ['2027-03-28T21:59:00Z', ['Sonntag', 'Montag']],
      ['2027-03-28T22:00:00Z', ['Montag']],
    ] as const
  ).map(([now, shown]) => ({
    what: `${shown.join(' and ')} at ${now}, Sunday cancelled and the clocks changing`,
    events: [off(on('2027-03-28', 'Sonntag', { series: 1 })), on('2027-03-29', 'Montag', { series: 1 })],
    now,
    shown: [...shown],
  })),
]

describe('the start page shows', () => {
  it.each(cases)('$what', ({ events, now, shown }) => {
    expect(nextPerSeries(events, new Date(now)).map((e) => e.name)).toEqual(shown)
  })
})

describe('the list with three places', () => {
  const now = new Date('2027-01-01T10:00:00Z')
  const aSeries = (n: number) => on(`2027-01-0${n + 1}`, `Reihe ${n}`, { series: n })
  const series: [Row, Row, Row, Row] = [aSeries(1), aSeries(2), aSeries(3), aSeries(4)]
  const names = (events: Row[], at = now) => startPageList(events, at, 3).map((e) => e.name)

  it.each<[string, Row[], string[]]>([
    [
      'keeps the last one for the next one-off event when series would fill them all',
      [...series, on('2027-02-04', 'CNC-Kurs'), on('2027-02-05', 'LAN-Party')],
      ['Reihe 1', 'Reihe 2', 'CNC-Kurs'],
    ],
    [
      'stays by date when a one-off event is among them anyway',
      [on('2027-01-01', 'LAN-Party'), ...series, on('2027-02-04', 'CNC-Kurs')],
      ['LAN-Party', 'Reihe 1', 'Reihe 2'],
    ],
    ['has only series when there is no one-off event', series, ['Reihe 1', 'Reihe 2', 'Reihe 3']],
    ['shows everything when it all fits', [series[0], on('2027-02-04', 'CNC-Kurs')], ['Reihe 1', 'CNC-Kurs']],
  ])('%s', (_what, events, shown) => {
    expect(names(events)).toEqual(shown)
  })

  it('gives the place to the following one-off event once the first is over', () => {
    const later = [5, 6, 7].map((n) => on(`2027-03-0${n}`, `Reihe ${n}`, { series: n }))
    const events = [on('2027-02-04', 'CNC-Kurs'), ...later, on('2027-04-01', 'LAN-Party')]
    expect(names(events, new Date('2027-02-05T10:00:00Z'))).toEqual(['Reihe 5', 'Reihe 6', 'LAN-Party'])
  })
  // S5.34
  const pair = (day: number, series: number): [Row, Row] => [
    off(on(`2027-01-0${day}`, `Reihe ${series} fällt aus`, { series })),
    on(`2027-01-1${day}`, `Reihe ${series} danach`, { series }),
  ]
  it.each<[string, Row[], string[]]>([
    [
      'gives a series two places while its next date is cancelled',
      [pair(2, 1)[0], series[1], pair(2, 1)[1], ...series.slice(2)],
      ['Reihe 1 fällt aus', 'Reihe 2', 'Reihe 1 danach'],
    ],
    [
      'shows the following date too when it would come too late for the list',
      [pair(2, 1)[0], ...series.slice(1), pair(2, 1)[1]],
      ['Reihe 1 fällt aus', 'Reihe 2', 'Reihe 1 danach'],
    ],
    [
      'lets the last single event make way when only one place is left for the two',
      [series[0], series[1], ...pair(4, 3)],
      ['Reihe 1', 'Reihe 3 fällt aus', 'Reihe 3 danach'],
    ],
    [
      'still keeps a place for a one-off event',
      [...pair(2, 1), on('2027-02-04', 'CNC-Kurs')],
      ['Reihe 1 fällt aus', 'Reihe 1 danach', 'CNC-Kurs'],
    ],
    [
      'keeps that place for a one-off event that takes place',
      [...series, off(on('2027-02-04', 'LAN-Party')), on('2027-02-05', 'CNC-Kurs')],
      ['Reihe 1', 'Reihe 2', 'CNC-Kurs'],
    ],
    [
      'shows a cancelled one-off event by its date',
      [off(on('2027-01-01', 'LAN-Party')), ...series, on('2027-02-05', 'CNC-Kurs')],
      ['LAN-Party', 'Reihe 1', 'CNC-Kurs'],
    ],
    [
      'never gets longer when every series pauses',
      [...pair(2, 1), ...pair(3, 2), ...pair(4, 3)].sort((a, b) => a.date.getTime() - b.date.getTime()),
      ['Reihe 1 fällt aus', 'Reihe 1 danach', 'Reihe 2 danach'],
    ],
  ])('%s', (_what, events, shown) => {
    expect(names(events)).toEqual(shown)
  })
})
