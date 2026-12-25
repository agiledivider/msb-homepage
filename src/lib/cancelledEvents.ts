import type { Where } from 'payload'
import type { Event } from '@/payload-types'
import { type Replacements, TAKES_PLACE } from './cancellation'
import { startOfTodayBerlin } from './eventTime'
import { findForRequest, findPublic } from './publicData'
import { relationId } from './seriesDates'

/**
 * The replacement dates of the cancelled ones among `events`. Read as a visitor,
 * in previews too: one that isn't live or is cancelled itself is left out.
 */
export async function loadReplacements(
  events: Pick<Event, 'id' | 'cancelled' | 'replacement'>[],
): Promise<Replacements> {
  const wanted = events.flatMap((e) => {
    const replacement = e.cancelled ? relationId(e.replacement) : undefined
    return replacement === undefined ? [] : [{ id: e.id, replacement }]
  })
  if (wanted.length === 0) return new Map()

  const { docs } = await findPublic({
    collection: 'events',
    where: { and: [{ id: { in: wanted.map((w) => w.replacement) } }, TAKES_PLACE] },
    limit: wanted.length,
    depth: 0,
    select: { slug: true, date: true },
  })
  const live = new Map(docs.map((d) => [d.id, { href: `/events/${d.slug ?? d.id}`, date: d.date }]))
  return new Map(
    wanted.flatMap(({ id, replacement }) => {
      const found = live.get(replacement)
      return found ? [[id, found] as const] : []
    }),
  )
}

/**
 * The next `limit` dates of a series or workshop, soonest first. The last place
 * goes to the next date that takes place when all the others are cancelled.
 */
export async function upcomingDates(mine: Where, limit: number): Promise<Event[]> {
  const upcoming: Where = { and: [mine, { date: { greater_than_equal: startOfTodayBerlin().toISOString() } }] }
  const query = { collection: 'events', sort: 'date', depth: 0 } as const
  const [{ docs }, takingPlace] = await Promise.all([
    findForRequest({ ...query, where: upcoming, limit }),
    findForRequest({ ...query, where: { and: [upcoming, TAKES_PLACE] }, limit: 1 }),
  ])
  const next = takingPlace.docs[0]
  return !next || docs.some((d) => d.id === next.id) ? docs : [...docs.slice(0, limit - 1), next]
}
