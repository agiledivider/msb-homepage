/** S10.5: search engines get the space's address, phone and the dates of the Offene Tür in a form they can read. */
import { describe, expect, it } from 'vitest'
import { internationalPhone, spaceJsonLd } from '@/lib/space'

describe('internationalPhone', () => {
  it.each([
    ['0228 81286980', '+4922881286980'],
    ['0228 81286980.', '+4922881286980'],
    ['+49 (0)228 / 8128-6980', '+4922881286980'],
    ['0049 228 81286980', '+4922881286980'],
  ])('%s', (typed, expected) => {
    expect(internationalPhone(typed)).toBe(expected)
  })

  it.each([[null], [''], ['folgt'], ['110'], ['0228 81286980 oder 0170 1234567'], ['81286980']])(
    'says nothing for %s',
    (typed) => {
      expect(internationalPhone(typed)).toBeUndefined()
    },
  )
})

describe('spaceJsonLd', () => {
  const dataOf = (over: Partial<Parameters<typeof spaceJsonLd>[0]> = {}) =>
    spaceJsonLd({ phone: '0228 81286980', openDoors: [], origin: 'https://example.org', ...over })

  it('names the space, where it is and how to reach it', () => {
    expect(dataOf()).toMatchObject({
      '@type': 'LocalBusiness',
      name: 'MakerSpace Bonn',
      url: 'https://example.org/',
      telephone: '+4922881286980',
      address: { streetAddress: 'Kennedyallee 18', postalCode: '53175', addressLocality: 'Bonn', addressCountry: 'DE' },
    })
  })

  it('gives each date its Berlin day and hours, in summer and in winter', () => {
    const openDoors = [
      { start: new Date('2026-10-24T16:00:00Z'), end: new Date('2026-10-24T19:30:00Z') },
      { start: new Date('2026-10-27T17:00:00Z'), end: new Date('2026-10-27T20:00:00Z') },
    ]
    const hours = { '@type': 'OpeningHoursSpecification', opens: '18:00:00' }
    expect(dataOf({ openDoors }).openingHoursSpecification).toEqual([
      { ...hours, validFrom: '2026-10-24', validThrough: '2026-10-24', closes: '21:30:00' },
      { ...hours, validFrom: '2026-10-27', validThrough: '2026-10-27', closes: '21:00:00' },
    ])
  })

  it('says nothing about hours it does not know', () => {
    expect(JSON.parse(JSON.stringify(dataOf()))).not.toHaveProperty('openingHoursSpecification')
  })
})
