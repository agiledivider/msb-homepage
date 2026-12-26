import type { CollectionBeforeChangeHook, PayloadRequest } from 'payload'
import { APIError } from 'payload'
import { isReviewer } from '@/access/roles'
import { onlyFiled, sameContent } from '../filing'
import { isAhead, publicationDate } from '../publicationDate'
import { EDITORIAL_SKIP, REVIEW_FIELDS } from '../types'
import { editorIntent, mayNotPublish } from './keepLive'

const approve = (data: Record<string, unknown>, req: PayloadRequest) => {
  data.reviewStatus = 'approved'
  data.reviewNote = ''
  if (req.user?.id) data.reviewedBy = req.user.id
  return data
}

/**
 * beforeChange gate, the one place that decides what the two buttons mean:
 *  - "Veröffentlichen" by a reviewer/admin: goes live, marked approved, an old
 *    rejection reason is cleared. From a list only what was submitted gets here
 *    (hooks/publishMany.ts).
 *  - the same button with a publication date ahead: approved, but it stays a
 *    draft until then (hooks/holdUntilDate.ts has already made it one).
 *  - "Zur Prüfung einreichen" (the same button for an editor): routed into
 *    review instead of going live (reviewStatus = 'in_review', stays a draft).
 *  - "Entwurf speichern" on an approved page: the new draft is not approved
 *    (the live version stays online), so it is marked 'draft' again. A planned
 *    version keeps its approval if only its folder changes. In review and
 *    rejected drafts keep their state until resubmitted, but a changed draft
 *    in review loses its submission date: that content was never submitted, so
 *    it can't be approved unopened (hooks/seenVersion.ts).
 *  - Restoring an old version as a draft is such a save too: the review state
 *    stays the document's own and doesn't come back with the old version.
 * Moving a published document into another folder passes unchanged.
 *
 * For an editor's change to a live document, hooks/keepLive.ts has already made
 * it a draft beside the live version and says in `editorIntent` what was meant.
 */
export const makePublishGate =
  (clock: () => Date = () => new Date()): CollectionBeforeChangeHook =>
  ({ data, req, context, operation, originalDoc, collection }) => {
    if (context?.[EDITORIAL_SKIP]) return data
    const intent = editorIntent(collection)
    if (intent === 'file') return data
    if (intent === 'unpublish') {
      throw new APIError('Nur Reviewer können Inhalte offline nehmen. Bitte einen Reviewer darum.', 403, null, true)
    }
    if (intent === 'schedule') return approve(data, req)
    // An editor's restored version is a draft like any other, even if it was published once.
    if (context?.isRestoringVersion && mayNotPublish(req, context)) data._status = 'draft'

    const submits = intent === 'submit' || (intent === 'submitIfLive' && originalDoc?._status === 'published')
    if (data?._status !== 'published' && !submits) {
      if (operation !== 'update' || !data) return data
      if (context?.isRestoringVersion) {
        for (const field of REVIEW_FIELDS) data[field] = originalDoc?.[field] ?? null
      }
      if (originalDoc?.reviewStatus === 'approved') {
        if (originalDoc._status !== 'draft' || !sameContent(data, originalDoc)) data.reviewStatus = 'draft'
      } else if (data.reviewStatus === 'approved') {
        // a reviewer's form opened before the approval was taken back
        data.reviewStatus = originalDoc?.reviewStatus
      }
      if (req.user && originalDoc?.reviewStatus === 'in_review' && !sameContent(data, originalDoc)) {
        data.submittedAt = null
      }
      return data
    }
    if (operation === 'update' && onlyFiled(data, originalDoc)) return data

    if (isReviewer(req.user)) {
      // The date came in at the last moment, or with an old version somebody restores: never online too early.
      if (isAhead(publicationDate(data, originalDoc), clock())) {
        throw new APIError(
          'Das Veröffentlichungsdatum liegt in der Zukunft. Bitte öffne den Eintrag und plane ihn dort ein.',
          409,
          null,
          true,
        )
      }
      return approve(data, req)
    }

    // editor attempted to publish → hold for review, do not go live
    data._status = 'draft'
    data.reviewStatus = 'in_review'
    data.submittedAt = new Date().toISOString()
    return data
  }
