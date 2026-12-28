/** S5.47: what the CMS says about a pin that has no effect. */
import { describe, expect, it } from 'vitest'
import { eventPinProblem, postPinProblem } from '@/lib/heroPins'

const NOW = new Date('2026-12-28T15:00:00.000Z')
const LIVE = { _status: 'published', reviewStatus: 'approved' } as const
const day = (d: string) => `${d}T12:00:00.000Z`

describe('a pinned post', () => {
  it.each([
    ['online', LIVE, null, undefined],
    ['online, until today', LIVE, day('2026-12-28'), undefined],
    ['online, until yesterday', LIVE, day('2026-12-27'), /27\.12\.2026/],
    ['a draft', { ...LIVE, _status: 'draft' as const }, null, /nicht online/],
    ['not approved', { ...LIVE, reviewStatus: 'in_review' as const }, null, /nicht online/],
  ])('%s', (_name, post, until, expected) => {
    const problem = postPinProblem(post, until, NOW)
    if (expected) expect(problem).toMatch(expected)
    else expect(problem).toBeUndefined()
  })
})

describe('a pinned event', () => {
  it.each([
    ['today', { ...LIVE, date: day('2026-12-28') }, undefined],
    ['yesterday', { ...LIVE, date: day('2026-12-27') }, /vorbei/],
    ['cancelled', { ...LIVE, date: day('2026-12-30'), cancelled: true }, /abgesagt/],
    ['a draft', { ...LIVE, _status: 'draft' as const, date: day('2026-12-30') }, /nicht online/],
  ])('%s', (_name, event, expected) => {
    const problem = eventPinProblem(event, NOW)
    if (expected) expect(problem).toMatch(expected)
    else expect(problem).toBeUndefined()
  })
})
