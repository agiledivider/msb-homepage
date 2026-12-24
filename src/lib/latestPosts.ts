import { IN_HERO } from '@/lib/heroContent'
import { findPublic } from '@/lib/publicData'

/** How many polaroids hang on the start page's photo line; the light chain is drawn for four. */
export const PHOTO_LINE_POSTS = 4

/**
 * The newest posts for the start page's photo line, however old they are.
 * "Nicht auf der Startseite zeigen" keeps a post off the line and out of the hero.
 */
export async function latestPosts() {
  const res = await findPublic({
    collection: 'blog',
    where: IN_HERO,
    sort: '-publishedAt',
    limit: PHOTO_LINE_POSTS,
    depth: 1,
  })
  return res.docs
}
