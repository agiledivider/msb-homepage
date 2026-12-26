import { onlyFiled, sameContent } from './filing'
import { isAhead, publicationDate } from './publicationDate'
import { REVIEW_FIELDS } from './types'

/**
 * What a save or a click on "Veröffentlichen" means. All rules, no side effects.
 *
 * A save is judged twice, because Payload decides whether the live row is
 * replaced before any per-document hook runs:
 *  1. before it starts: may it go over the live version, or beside it as a
 *     draft? `editorsIntent` and `goesOnlineLater`, carried out by hooks/keepLive.ts.
 *  2. per document, with the content about to be written: `outcomeOf` says what
 *     becomes of it and its review status, carried out by hooks/publishGate.ts.
 * A publish from a list has one more rule in between: only what was submitted
 * (hooks/publishMany.ts). EDITORIAL_SKIP bypasses everything here.
 */

type Data = Record<string, unknown>

/**
 * The answer of step 1, for step 2. An editor's update of live content means:
 *  - submit          "Zur Prüfung einreichen"
 *  - submitIfLive    a plain API write without a status: submits, unless an
 *                    unsubmitted draft is already waiting
 *  - draft           keep the change as a draft
 *  - unpublish       refused
 *  - file            only moved to another folder: takes effect live
 *  - fileBeside      the same with a newer draft waiting: both versions move
 * And a reviewer's publish can mean, for new content too:
 *  - schedule        approved, goes online at its date
 * Every other save has no intent: Payload writes it as it was sent.
 */
export type Intent = 'submit' | 'submitIfLive' | 'draft' | 'unpublish' | 'file' | 'fileBeside' | 'schedule'

/** The parts of an update request that say what is meant. */
export type SaveRequest = { data?: Data; draft?: boolean; unpublishAllLocales?: boolean }

export const isFolderOnly = ({ data, draft }: SaveRequest): boolean =>
  !draft && data !== undefined && Object.keys(data).length === 1 && 'folder' in data

/** Step 1 for an editor changing live content. `newest` may be a draft beside the live version; a bulk update has none. */
export function editorsIntent(save: SaveRequest, newest?: Data): Intent {
  const { data = {}, draft, unpublishAllLocales } = save
  if (!draft && save.data && onlyFiled(save.data, newest)) return 'file'
  if (isFolderOnly(save)) return 'fileBeside'
  if (data._status === 'published') return 'submit'
  if ((!draft || unpublishAllLocales) && data._status === 'draft' && Object.keys(data).length === 1) return 'unpublish'
  return draft || data._status === 'draft' ? 'draft' : 'submitIfLive'
}

/** Step 1 for a reviewer's publish: with a date ahead it is planned (S5.22). */
export const goesOnlineLater = (data: Data, newest: Data | undefined, now: Date): boolean =>
  isAhead(publicationDate(data, newest), now)

/** One document about to be written. */
export type Write = {
  intent?: Intent
  data: Data
  /** The newest version so far; undefined for a new entry. */
  original?: Data
  isCreate?: boolean
  isRestore?: boolean
  /** Nobody for a script. */
  user?: { id?: unknown; isReviewer: boolean }
  now: Date
}

/** The fields the save changes on top of what was sent, or why it is refused. */
export type Outcome = { changes: Data } | { refusal: string; status: 403 | 409 }

const AS_SENT: Outcome = { changes: {} }

/** Step 2. */
export function outcomeOf({ intent, data: sent, original, isCreate, isRestore, user, now }: Write): Outcome {
  // Moving a live entry into another folder isn't an edit.
  if (intent === 'file') return AS_SENT
  if (intent === 'unpublish') {
    return { refusal: 'Nur Reviewer können Inhalte offline nehmen. Bitte einen Reviewer darum.', status: 403 }
  }
  // "Veröffentlichen" with a date ahead: approved, but it stays a draft until then.
  const approved = { reviewStatus: 'approved', reviewNote: '', ...(user?.id ? { reviewedBy: user.id } : {}) }
  if (intent === 'schedule') return { changes: approved }

  // An editor's restored version is a draft like any other, even if it was published once.
  const forced: Data = isRestore && user && !user.isReviewer ? { _status: 'draft' } : {}
  const data = { ...sent, ...forced }
  const submits = intent === 'submit' || (intent === 'submitIfLive' && original?._status === 'published')
  if (data._status !== 'published' && !submits) {
    const changes = isCreate ? {} : draftChanges(data, original, Boolean(isRestore), Boolean(user))
    return { changes: { ...forced, ...changes } }
  }
  if (!isCreate && onlyFiled(data, original)) return AS_SENT

  if (!user?.isReviewer) {
    // "Zur Prüfung einreichen", the same button for an editor: held for review, not live.
    return { changes: { _status: 'draft', reviewStatus: 'in_review', submittedAt: now.toISOString() } }
  }
  // The date came in at the last moment, or with an old version somebody restores: never online too early.
  if (goesOnlineLater(data, original, now)) {
    return {
      refusal: 'Das Veröffentlichungsdatum liegt in der Zukunft. Bitte öffne den Eintrag und plane ihn dort ein.',
      status: 409,
    }
  }
  // "Veröffentlichen": live, approved, an old rejection reason is cleared.
  return { changes: approved }
}

/**
 * "Entwurf speichern": the review status always tells the truth about this content.
 *  - Over an approved version the new draft is not approved. A planned version
 *    keeps its approval if only its folder changes.
 *  - In review and rejected drafts keep their state until resubmitted, but a
 *    changed draft in review loses its submission date: that content was never
 *    submitted, so it can't be approved unopened (hooks/seenVersion.ts).
 *  - Restoring an old version as a draft is such a save too: the review state
 *    stays the document's own and doesn't come back with the old version.
 */
function draftChanges(data: Data, original: Data | undefined, isRestore: boolean, hasUser: boolean): Data {
  const changes: Data = isRestore ? Object.fromEntries(REVIEW_FIELDS.map((f) => [f, original?.[f] ?? null])) : {}
  const draft = () => ({ ...data, ...changes })
  const edited = () => !sameContent(draft(), original)

  if (original?.reviewStatus === 'approved') {
    if (original._status !== 'draft' || edited()) changes.reviewStatus = 'draft'
  } else if (draft().reviewStatus === 'approved') {
    // a reviewer's form opened before the approval was taken back
    changes.reviewStatus = original?.reviewStatus
  }
  if (hasUser && original?.reviewStatus === 'in_review' && edited()) changes.submittedAt = null
  return changes
}
