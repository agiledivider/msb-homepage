import type { CollectionBeforeChangeHook } from 'payload'
import { APIError } from 'payload'

/**
 * S2.13: a reviewer decides about the version they saw, not about whatever is
 * newest by the time the request arrives.
 *
 * A version is named by the document's `updatedAt`: every save sets it on the
 * server, also an autosave, which overwrites its version and keeps its id.
 */
export type Decision = 'approve' | 'request-changes'

/** `checked`: nested writes of the same request share the context and aren't the reviewer's decision. */
type SeenVersion = { version: string; decision: Decision; checked: boolean }

const SEEN_VERSION = 'editorialSeenVersion'

/** The `context` of the update that carries out the decision. */
export const seenVersion = (version: string, decision: Decision) => ({
  [SEEN_VERSION]: { version, decision, checked: false } satisfies SeenVersion,
})

const conflict = (message: string) => new APIError(message, 409, null, true)

/**
 * Compares inside the update itself: `originalDoc` is the version Payload has
 * loaded and is about to publish, so no save can slip in between.
 */
export const makeCheckSeenVersion =
  (): CollectionBeforeChangeHook =>
  ({ data, context, originalDoc }) => {
    const seen = context?.[SEEN_VERSION] as SeenVersion | undefined
    if (!seen || seen.checked) return data
    seen.checked = true

    if (originalDoc?.reviewStatus !== 'in_review') {
      throw conflict('Der Entwurf ist nicht mehr in Prüfung. Bitte sieh ihn dir noch einmal an.')
    }
    if (originalDoc.updatedAt !== seen.version) {
      throw conflict('Der Entwurf wurde inzwischen geändert. Bitte sieh ihn dir noch einmal an.')
    }
    // changed since it was submitted (publishGate.ts): the form shows it, one click in a list doesn't
    if (seen.decision === 'approve' && !originalDoc.submittedAt) {
      throw conflict('Der Entwurf wurde nach dem Einreichen geändert. Bitte öffne ihn und gib ihn dort frei.')
    }
    return data
  }
