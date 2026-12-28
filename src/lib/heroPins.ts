import type { Where } from 'payload'
import { TAKES_PLACE } from '@/lib/cancellation'
import { startOfTodayBerlin } from '@/lib/eventTime'
import type { Blog, Event } from '@/payload-types'

/** Pinned entries in the start-page carousel (S5.47): the rules shared by the site and the CMS. */

/** An event that may still come: it takes place, today (`since`, Berlin) or later. */
export const isAhead = (since: string): Where => ({ and: [TAKES_PLACE, { date: { greater_than_equal: since } }] })

/** The last day still counts, so the end is compared with the start of today (Berlin). */
export const pinHasEnded = (until: string | null | undefined, since: string): boolean =>
  Boolean(until) && Date.parse(String(until)) < Date.parse(since)

const dayFmt = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeZone: 'Europe/Berlin' })
/** The day of a pin or an event, as editors read it: 05.01.2026. */
export const pinDay = (iso: string): string => dayFmt.format(new Date(iso))

const isLive = (doc: Pick<Blog | Event, '_status' | 'reviewStatus'>) =>
  doc._status === 'published' && doc.reviewStatus === 'approved'

/** What keeps an entry out of the carousel, pinned or not; `effect` is what that means for its pin. */
type Obstacle = { effect: string; reason: string }

export const postObstacle = (post: Pick<Blog, '_status' | 'reviewStatus'>): Obstacle | undefined =>
  isLive(post) ? undefined : { effect: 'Wirkt gerade nicht', reason: 'Der Beitrag ist nicht online.' }

export function eventObstacle(
  event: Pick<Event, '_status' | 'reviewStatus' | 'cancelled' | 'date'>,
  now: Date,
): Obstacle | undefined {
  if (!isLive(event)) return { effect: 'Wirkt gerade nicht', reason: 'Das Event ist nicht online.' }
  if (event.cancelled) return { effect: 'Wirkt nicht', reason: 'Das Event ist abgesagt.' }
  if (Date.parse(event.date) < startOfTodayBerlin(now).getTime())
    return { effect: 'Wirkt nicht mehr', reason: `Das Event vom ${pinDay(event.date)} ist vorbei.` }
  return undefined
}

/** Why the carousel ignores the pinned post, for the CMS; undefined while it shows the post. */
export function postPinProblem(
  post: Pick<Blog, '_status' | 'reviewStatus'>,
  until: string | null | undefined,
  now: Date,
): string | undefined {
  const instead = 'Das Karussell zeigt den neuesten Beitrag.'
  const obstacle = postObstacle(post)
  if (obstacle) return `${obstacle.effect}: ${obstacle.reason} ${instead}`
  if (until && pinHasEnded(until, startOfTodayBerlin(now).toISOString()))
    return `Wirkt nicht mehr: Der Beitrag war bis ${pinDay(until)} angepinnt. ${instead}`
  return undefined
}

/** The same for the pinned event. */
export function eventPinProblem(
  event: Pick<Event, '_status' | 'reviewStatus' | 'cancelled' | 'date'>,
  now: Date,
): string | undefined {
  const obstacle = eventObstacle(event, now)
  return obstacle && `${obstacle.effect}: ${obstacle.reason} Das Karussell zeigt das nächste Event.`
}
