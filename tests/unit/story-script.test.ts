import { describe, expect, it } from 'vitest'
import { findStory, markDone } from '../../scripts/story'

const BACKLOG = `# Backlog

## E5 — Content

### ✅ S5.4 — Tickets (M) — 2026-12-04
**Status:** ✅ done 2026-12-04 (Falk).

### ⏳ S5.46 — Opening hours (S)
Problem.

**AC:** it works.

### 🟡 S5.47 — Half done (S)
**Status:** 🟡 first part done.

## E6 — Tooling
`

describe('findStory', () => {
  it('returns exactly one story and its line', () => {
    expect(findStory(BACKLOG, 'S5.46')).toEqual({
      line: 8,
      text: '### ⏳ S5.46 — Opening hours (S)\nProblem.\n\n**AC:** it works.',
    })
    expect(findStory(BACKLOG, 's5.4').line).toBe(5)
    expect(findStory(BACKLOG, 'S5.47').text).not.toContain('E6')
  })

  it('says when there is none', () => {
    expect(() => findStory(BACKLOG, 'S9.99')).toThrow('no story S9.99')
  })
})

describe('markDone', () => {
  it('changes the heading, adds the status and nothing else', () => {
    expect(markDone(BACKLOG, 'S5.46', '2026-12-27')).toBe(
      BACKLOG.replace(
        '### ⏳ S5.46 — Opening hours (S)',
        '### ✅ S5.46 — Opening hours (S) — 2026-12-27\n**Status:** ✅ done 2026-12-27 (Falk).',
      ),
    )
  })

  it.each([
    ['S5.4', /already done/],
    ['S5.47', /by hand/],
  ])('leaves %s alone', (id, message) => {
    expect(() => markDone(BACKLOG, id, '2026-12-27')).toThrow(message)
  })
})
