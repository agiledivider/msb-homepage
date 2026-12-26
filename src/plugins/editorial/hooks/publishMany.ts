import type {
  CollectionBeforeChangeHook,
  CollectionBeforeOperationHook,
  RequestContext,
  SanitizedCollectionConfig,
} from 'payload'
import { APIError } from 'payload'
import { isReviewer } from '@/access/roles'
import { EDITORIAL_SKIP, REVIEW_FIELDS } from '../types'

/**
 * S2.16: publishing several entries at once doesn't skip the review.
 *
 * Whoever publishes from a list hasn't read what goes online, unlike in the
 * entry's own form. So a reviewer's bulk publish only takes entries that are in
 * review and unchanged since they were submitted, or live without a newer draft
 * (then the only change is the reviewer's own bulk edit). The others are refused
 * one by one and stay as they are.
 */

/** Why an entry was left out, in the reviewer's words. */
export const LEFT_OUT_REASONS = [
  'Noch nicht eingereicht',
  'Abgelehnt',
  'Nach dem Einreichen geändert',
  'Schon eingeplant',
] as const
type Reason = (typeof LEFT_OUT_REASONS)[number]
export type LeftOut = { id: number | string; title: string; reason: Reason }

const PUBLISH_MANY = 'publishMany'
const LEFT_OUT = 'editorialLeftOut'

/** What a bulk publish of this request left out, for its answer (endpoints/updateMany.ts). */
export const leftOutOf = (context: RequestContext): LeftOut[] => (context[LEFT_OUT] as LeftOut[] | undefined) ?? []

const reasonToLeaveOut = (newest: Record<string, unknown>): Reason | undefined => {
  if (newest._status === 'published') return undefined
  if (newest.reviewStatus === 'changes_requested') return 'Abgelehnt'
  if (newest.reviewStatus === 'approved') return 'Schon eingeplant'
  if (newest.reviewStatus !== 'in_review') return 'Noch nicht eingereicht'
  // publishGate.ts empties the date when a submitted draft is changed
  return newest.submittedAt ? undefined : 'Nach dem Einreichen geändert'
}

/**
 * Marks a reviewer's bulk publish for the check below. Only here can a hook tell
 * bulk from single; the mark travels on this operation's copy of the config, like
 * the editor's intent in keepLive.ts. With the draft flag Payload loads the newest
 * versions, not the live rows; `_status: 'published'` still puts them online.
 * Review fields are dropped from every bulk change, so entries can't be marked as
 * submitted first and published after.
 */
export const makeMarkPublishMany =
  (): CollectionBeforeOperationHook =>
  ({ args, operation, req, context }) => {
    if (operation !== 'update' || context?.[EDITORIAL_SKIP] || !isReviewer(req.user)) return args
    const { id, data, collection } = args as unknown as {
      id?: unknown
      data?: Record<string, unknown>
      collection: { config: SanitizedCollectionConfig }
    }
    if (id !== undefined || !data) return args
    for (const field of REVIEW_FIELDS) delete data[field]
    if (data._status !== 'published') return args
    const config = { ...collection.config, custom: { ...collection.config.custom, [PUBLISH_MANY]: true } }
    return { ...args, draft: true, collection: { ...collection, config } } as unknown as typeof args
  }

/** `originalDoc` is the version Payload has loaded and is about to publish, so no save can slip in between. */
export const makeCheckPublishMany =
  (): CollectionBeforeChangeHook =>
  ({ data, originalDoc, collection, context }) => {
    if (!collection.custom?.[PUBLISH_MANY]) return data
    const reason = reasonToLeaveOut(originalDoc)
    if (!reason) return data
    const entry: LeftOut = { id: originalDoc.id, title: originalDoc.title || `#${originalDoc.id}`, reason }
    context[LEFT_OUT] = [...leftOutOf(context), entry]
    throw new APIError(`${reason}: „${entry.title}“.`, 409, null, true)
  }
