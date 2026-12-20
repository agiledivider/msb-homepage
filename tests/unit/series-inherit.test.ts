/**
 * S5.39: which details of a date differ from its series, and what a date
 * takes over when the series changes. Pure.
 */
import { describe, expect, it } from 'vitest'
import { differences, followSeries } from '@/lib/seriesInherit'

const series = {
  title: 'Offene Tür',
  timeLabel: '18–21',
  location: 'Kennedyallee 18',
  image: { id: 271 },
  membersOnly: false,
  workshops: [{ id: 4 }, { id: 2 }],
  description: 'Schau vorbei.',
}

describe('differences', () => {
  it('sees no difference between ids and populated relations, empty and missing, false and unset', () => {
    expect(
      differences(
        {
          title: 'Offene Tür',
          timeLabel: '18–21',
          location: 'Kennedyallee 18',
          image: 271,
          workshops: [2, 4],
          description: 'Schau vorbei.',
          category: '',
        },
        series,
      ),
    ).toEqual([])
  })

  it('names each detail the date changed', () => {
    expect(differences({ ...series, title: 'Offene Tür: Löten', image: 12, membersOnly: true }, series)).toEqual([
      'title',
      'image',
      'membersOnly',
    ])
  })
})

describe('followSeries', () => {
  const changed = { ...series, title: 'Offene Tür (neu)', image: { id: 300 }, workshops: [{ id: 5 }] }

  it('takes over every change of the series', () => {
    expect(followSeries(series, changed, [])).toEqual({ title: 'Offene Tür (neu)', image: 300, workshops: [5] })
  })

  it('leaves the details the date changed itself', () => {
    expect(followSeries({ ...series, title: 'Löt-Abend' }, changed, ['title'])).toEqual({ image: 300, workshops: [5] })
  })

  it('writes nothing to a date that already follows', () => {
    expect(followSeries(changed, changed, [])).toEqual({})
  })

  it('makes a date equal to its series, except its own details (property)', () => {
    const dates = [{}, series, { title: 'x', location: 'y', membersOnly: true, workshops: [9] }]
    const owns: string[][] = [[], ['title'], ['location', 'workshops']]
    for (const date of dates)
      for (const own of owns) {
        const after = { ...date, ...followSeries(date, changed, own) }
        expect(differences(after, changed).every((f) => own.includes(f))).toBe(true)
      }
  })
})
