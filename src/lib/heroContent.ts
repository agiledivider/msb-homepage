import type { Where } from 'payload'
import { TAKES_PLACE } from '@/lib/cancellation'
import { getPayloadClient } from '@/lib/getPayload'
import { isAhead, pinHasEnded } from '@/lib/heroPins'
import { findPublic } from '@/lib/publicData'

/** Not ticked "Nicht im Startseiten-Hero zeigen" (unset counts as shown). */
export const IN_HERO: Where = {
  or: [{ hideFromHero: { equals: false } }, { hideFromHero: { exists: false } }],
}

/** The first live entry as the hero shows it: with its pictures. */
const first = async <S extends 'blog' | 'events'>(collection: S, where: Where, sort?: string) =>
  (await findPublic({ collection, where, sort, limit: 1, depth: 2 })).docs[0]

const newestPost = () => first('blog', IN_HERO, '-publishedAt')

const nextEvent = async (since: string) =>
  (await first('events', { and: [IN_HERO, isAhead(since)] }, 'date')) ??
  (await first('events', { and: [IN_HERO, TAKES_PLACE] }, '-date'))

/** What editors pinned in the hero settings (S5.47), as far as it can be shown. */
async function pinned(since: string) {
  const payload = await getPayloadClient()
  const { pinnedPost, pinnedPostUntil, pinnedEvent } = await payload.findGlobal({ slug: 'heroSettings', depth: 0 })
  const [post, event] = await Promise.all([
    pinnedPost && !pinHasEnded(pinnedPostUntil, since) ? first('blog', { id: { equals: pinnedPost } }) : undefined,
    pinnedEvent ? first('events', { and: [{ id: { equals: pinnedEvent } }, isAhead(since)] }) : undefined,
  ])
  return { post, event }
}

/**
 * What the start-page hero shows on its blog and event faces: what editors
 * pinned, otherwise the newest post and the next upcoming event (or, without
 * one, the latest past event), each skipping anything kept out of the hero and
 * cancelled events (S5.34). `since` is the start of today (Berlin).
 */
export async function heroContent(since: string) {
  const pins = await pinned(since)
  const [post, event] = await Promise.all([pins.post ?? newestPost(), pins.event ?? nextEvent(since)])
  return { post, event, eventIsPinned: Boolean(pins.event) }
}
