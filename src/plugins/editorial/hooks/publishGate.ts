import type { CollectionBeforeChangeHook } from 'payload'
import { APIError } from 'payload'
import { isReviewer } from '@/access/roles'
import { outcomeOf } from '../saveRules'
import { EDITORIAL_SKIP } from '../types'
import { intentOf } from './keepLive'

/**
 * Carries out step 2 of saveRules.ts: what becomes of each document and its
 * review status. For a change that may not go online now, keepLive.ts has
 * already made it a draft beside the live version.
 */
export const makePublishGate =
  (): CollectionBeforeChangeHook =>
  ({ data, req, context, operation, originalDoc, collection }) => {
    if (context?.[EDITORIAL_SKIP] || !data) return data
    const outcome = outcomeOf({
      intent: intentOf(collection),
      data,
      original: originalDoc,
      isCreate: operation === 'create',
      isRestore: Boolean(context?.isRestoringVersion),
      user: req.user ? { id: req.user.id, isReviewer: isReviewer(req.user) } : undefined,
      now: new Date(),
    })
    if ('refusal' in outcome) throw new APIError(outcome.refusal, outcome.status, null, true)
    return Object.assign(data, outcome.changes)
  }
