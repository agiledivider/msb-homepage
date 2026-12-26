import { z } from 'zod'

/**
 * When an error is worth a push message (S6.12, decided by Falk): the first
 * time at once, the same one again after a day at the earliest, with the count.
 * Hundreds of different errors at once are capped, too. Pure: state and clock
 * are passed in; the state is saved, so a restart doesn't start over.
 */

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const RETRY_AFTER = 15 * MINUTE
const MAX_PER_HOUR = 6
const MAX_PER_DAY = 20
export const MAX_TESTS_PER_HOUR = 5
const MAX_GROUPS = 1_000

export const PushState = z.object({
  /** Per error: when it may report again, whether it was reported, and how often it occurred since. */
  groups: z.record(z.string(), z.object({ nextAt: z.number(), reported: z.boolean(), since: z.number() })),
  sent: z.array(z.number()),
  tests: z.array(z.number()),
  /** Different errors that got no message because of the caps. */
  skipped: z.array(z.string()),
  last: z.object({ at: z.number(), ok: z.boolean() }).nullable(),
})
export type PushState = z.infer<typeof PushState>

export const noPushes = (): PushState => ({ groups: {}, sent: [], tests: [], skipped: [], last: null })

export type Push =
  | { kind: 'test' }
  /** `count`: how often since the last message. `pausedUntil`: no more messages before then. */
  | { kind: 'new' | 'again'; count: number; skipped: number; pausedUntil: number | null }

const within = (times: number[], now: number, span: number) => times.filter((t) => now - t < span)

export const testsLeft = (state: PushState, now: number): number =>
  Math.max(0, MAX_TESTS_PER_HOUR - within(state.tests, now, HOUR).length)

/** When the next message may go out; `now` or earlier: at once. */
function freeAt(sent: number[], now: number): number {
  const freeAgain = (max: number, span: number) => {
    const blocking = within(sent, now, span).at(-max) // undefined: fewer than `max` in that time
    return blocking === undefined ? 0 : blocking + span
  }
  return Math.max(freeAgain(MAX_PER_HOUR, HOUR), freeAgain(MAX_PER_DAY, DAY))
}

/** Counts the error and says which message to send, if any. Changes `state`. */
export function decide(state: PushState, group: string, isTest: boolean, now: number): Push | null {
  if (isTest) {
    if (testsLeft(state, now) === 0) return null
    state.tests = [...within(state.tests, now, HOUR), now]
    return { kind: 'test' }
  }
  const known = state.groups[group]
  if (known) known.since++
  if (known && now < known.nextAt) return null

  state.sent = within(state.sent, now, DAY)
  if (freeAt(state.sent, now) > now) {
    if (!state.skipped.includes(group) && state.skipped.length < MAX_GROUPS) state.skipped.push(group)
    return null
  }
  state.sent.push(now)
  const pausedUntil = freeAt(state.sent, now)
  const push: Push = {
    kind: known?.reported ? 'again' : 'new',
    count: known?.since ?? 1,
    skipped: state.skipped.filter((g) => g !== group).length,
    pausedUntil: pausedUntil > now ? pausedUntil : null,
  }
  state.skipped = []
  state.groups[group] = { nextAt: now + DAY, reported: known?.reported ?? false, since: 0 }
  forgetOldest(state)
  return push
}

/** A message that didn't get through is tried again when the error comes back, but not at once. */
export function settle(state: PushState, group: string, push: Push, ok: boolean, now: number): void {
  state.last = { at: now, ok }
  const entry = state.groups[group]
  if (push.kind === 'test' || !entry) return
  if (ok) entry.reported = true
  else {
    entry.nextAt = now + RETRY_AFTER
    entry.since += push.count
  }
}

function forgetOldest(state: PushState): void {
  const groups = Object.entries(state.groups)
  if (groups.length <= MAX_GROUPS) return
  const newest = groups.sort(([, a], [, b]) => b.nextAt - a.nextAt).slice(0, MAX_GROUPS)
  state.groups = Object.fromEntries(newest)
}
