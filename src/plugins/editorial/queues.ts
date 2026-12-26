import type { Payload } from 'payload'

/** What the start page lists (components/ReviewDashboard.tsx). */

/** `version` names what the card shows, so approving it can't hit a newer one (hooks/seenVersion.ts). */
type QueuedDoc = {
  id: string | number
  title?: string
  version: string
  changedSinceSubmit: boolean
  /** the publication date it asks for, if any */
  publishAt?: string
}
export type QueueGroup = { slug: string; docs: QueuedDoc[] }

/** The documents whose newest version has this review status, per collection. */
export const loadReviewQueue = (
  payload: Payload,
  collections: string[],
  status: string,
  limit = 25,
): Promise<QueueGroup[]> =>
  Promise.all(
    collections.map(async (slug) => {
      const res = await payload.find({
        collection: slug as never,
        where: { reviewStatus: { equals: status } } as never,
        draft: true,
        overrideAccess: true,
        depth: 0,
        limit,
      })
      const docs = (res.docs as Record<string, unknown>[]).map((d) => ({
        id: d.id as QueuedDoc['id'],
        title: d.title as QueuedDoc['title'],
        version: String(d.updatedAt),
        changedSinceSubmit: status === 'in_review' && !d.submittedAt,
        publishAt: (d.publishedAt as string | null) ?? undefined,
      }))
      return { slug, docs }
    }),
  )

/** S9.5: a draft nobody has submitted yet, with who saved it last. */
export type OpenDraft = {
  collection: string
  collectionLabel: string
  id: string | number
  title: string
  updatedAt: string
  /** null: saved without a logged-in user (seed, script) or before S9.5 */
  editor: string | null
  viaClaude: boolean
}

const userName = (u: unknown): string | null => {
  if (!u || typeof u !== 'object') return null
  const { name, email } = u as { name?: unknown; email?: unknown }
  return typeof name === 'string' && name ? name : typeof email === 'string' && email ? email : null
}

/** Whose drafts: the ones this user created or saved last, or everybody else's. */
export type DraftOwner = { userId: string | number; own: boolean }

/** Seeds and scripts leave both fields empty; those drafts count as someone else's. */
const ownerFilter = ({ userId, own }: DraftOwner) =>
  own
    ? { or: [{ createdBy: { equals: userId } }, { lastEditedBy: { equals: userId } }] }
    : {
        and: ['createdBy', 'lastEditedBy'].map((field) => ({
          or: [{ [field]: { not_equals: userId } }, { [field]: { exists: false } }],
        })),
      }

/**
 * S9.5: the latest version is a draft that hasn't been submitted (reviewStatus
 * 'draft'), across the given collections, newest first. Drafts in review or
 * sent back have their own boxes. With `owner`, only that side of the list; each
 * side has its own limit, so other people's drafts never push out your own.
 */
export async function loadOpenDrafts(
  payload: Payload,
  collections: string[],
  limit = 25,
  owner?: DraftOwner,
): Promise<OpenDraft[]> {
  const perCollection = await Promise.all(
    collections.map(async (slug) => {
      const res = await payload.find({
        collection: slug as never,
        where: {
          and: [
            { reviewStatus: { equals: 'draft' } },
            { _status: { equals: 'draft' } },
            ...(owner ? [ownerFilter(owner)] : []),
          ],
        } as never,
        draft: true,
        overrideAccess: true,
        depth: 1,
        sort: '-updatedAt',
        limit,
      })
      const label = payload.config.collections.find((c) => c.slug === slug)?.labels?.plural
      return (res.docs as Record<string, unknown>[]).map((d) => ({
        collection: slug,
        collectionLabel: typeof label === 'string' ? label : slug,
        id: d.id as string | number,
        title: typeof d.title === 'string' && d.title ? d.title : `#${String(d.id)}`,
        updatedAt: String(d.updatedAt),
        editor: userName(d.lastEditedBy) ?? userName(d.createdBy),
        viaClaude: d.lastEditedViaClaude === true,
      }))
    }),
  )
  return perCollection
    .flat()
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    .slice(0, limit)
}
