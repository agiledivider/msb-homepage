import { startOfTodayBerlin } from '@/lib/eventTime'
import { eventObstacle, eventPinProblem, pinDay, pinHasEnded, postObstacle, postPinProblem } from '@/lib/heroPins'
import type { Blog, Event, HeroSetting } from '@/payload-types'

/**
 * Pinning a post or an event from its own page in the CMS (S5.47). It reads and
 * writes the pins of the hero settings through the CMS's own REST API, so the
 * rights and rules of that page apply here too.
 */

export type PinTarget = { collection: 'blog' | 'events'; id: number | string }

/** One request to the REST API: a POST when there is a body. Throws when it is refused. */
export type CmsCall = <T>(path: string, body?: object) => Promise<T>

/** What the control shows. */
export type PinStand =
  /** `problem`: the carousel ignores the pin; `renewable`: only because its end date has passed. */
  | { pinned: true; until?: string; problem?: string; renewable: boolean }
  /** `blocked`: why this entry can't be pinned; `other`: what a new pin would replace. */
  | { pinned: false; blocked?: string; other?: string }

const HERO = '/globals/heroSettings?depth=0'

const load = async (call: CmsCall, { collection, id }: PinTarget) => {
  // Without `draft`, this is the live version, whatever newer draft is in the form.
  const path = `/${collection}/${id}?depth=0`
  return collection === 'blog'
    ? ({ collection, doc: await call<Blog>(path) } as const)
    : ({ collection, doc: await call<Event>(path) } as const)
}
type Entry = Awaited<ReturnType<typeof load>>

const obstacleOf = (e: Entry, now: Date) => (e.collection === 'blog' ? postObstacle(e.doc) : eventObstacle(e.doc, now))
const problemOf = (e: Entry, pins: HeroSetting, now: Date) =>
  e.collection === 'blog' ? postPinProblem(e.doc, pins.pinnedPostUntil, now) : eventPinProblem(e.doc, now)

/** The dates of a series share one title, so an event is named with its day. */
const nameOf = (e: Entry) =>
  e.collection === 'blog' ? `„${e.doc.title}“` : `„${e.doc.title}“ am ${pinDay(e.doc.date)}`

export async function readPin(call: CmsCall, target: PinTarget, now: Date): Promise<PinStand> {
  const [pins, entry] = await Promise.all([call<HeroSetting>(HERO), load(call, target)])
  const isPost = target.collection === 'blog'
  const pinnedId = (isPost ? pins.pinnedPost : pins.pinnedEvent) as number | null | undefined
  const obstacle = obstacleOf(entry, now)

  if (pinnedId && String(pinnedId) === String(target.id)) {
    const until = isPost ? pins.pinnedPostUntil : undefined
    return {
      pinned: true,
      until: until ? pinDay(until) : undefined,
      problem: problemOf(entry, pins, now),
      renewable: !obstacle && pinHasEnded(until, startOfTodayBerlin(now).toISOString()),
    }
  }
  if (obstacle) return { pinned: false, blocked: obstacle.reason }
  if (!pinnedId) return { pinned: false }
  const other = await load(call, { collection: target.collection, id: pinnedId })
  return { pinned: false, other: `${nameOf(other)}${problemOf(other, pins, now) ? ' (wirkt gerade nicht)' : ''}` }
}

/**
 * Pins or releases the entry. Nothing is written when the pins or the entry are
 * no longer as `seen`: an old page must not release what a colleague has pinned since.
 */
export async function changePin(
  call: CmsCall,
  target: PinTarget,
  action: 'pin' | 'release',
  seen: PinStand,
  now: Date,
): Promise<'done' | 'outdated'> {
  if (JSON.stringify(await readPin(call, target, now)) !== JSON.stringify(seen)) return 'outdated'
  const id = action === 'pin' ? Number(target.id) : null
  // A new pin starts without the end date of the old one.
  await call(HERO, target.collection === 'blog' ? { pinnedPost: id, pinnedPostUntil: null } : { pinnedEvent: id })
  return 'done'
}
