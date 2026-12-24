import { describe, expect, it } from 'vitest'
import { firstAdvent, isLightSeason } from '@/lib/lightSeason'

describe('firstAdvent', () => {
  it.each([
    [2022, '2022-11-27'], // 25 December is a Sunday: the fourth Advent is the 18th
    [2023, '2023-12-03'], // the fourth Advent is Christmas Eve, the latest possible year
    [2024, '2024-12-01'],
    [2025, '2025-11-30'],
    [2026, '2026-11-29'],
  ])('%i → %s', (year, expected) => {
    expect(firstAdvent(year)).toBe(expected)
  })
})

describe('isLightSeason', () => {
  it.each([
    ['the evening before the first Advent', '2026-11-28T22:59:00Z', false],
    ['midnight in Berlin on the first Advent', '2026-11-28T23:00:00Z', true],
    ['Christmas Eve', '2026-12-24T12:00:00Z', true],
    ['New Year', '2026-12-31T23:30:00Z', true],
    ['late on 6 January', '2027-01-06T22:59:00Z', true],
    ['midnight in Berlin on 7 January', '2027-01-06T23:00:00Z', false],
    ['summer', '2026-07-01T12:00:00Z', false],
  ])('%s: %s → %s', (_name, now, expected) => {
    expect(isLightSeason(new Date(now))).toBe(expected)
  })
})
