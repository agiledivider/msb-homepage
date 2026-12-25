export type ReviewStatus = 'draft' | 'in_review' | 'changes_requested' | 'approved'

/** Review metadata only the review workflow writes; never taken from an editor or an MCP client. */
export const REVIEW_FIELDS = ['reviewStatus', 'reviewNote', 'reviewedBy', 'submittedAt'] as const

export interface EditorialOptions {
  /** Collection slugs the workflow applies to (must have versions.drafts). */
  collections: string[]
  /** Per-collection field names only reviewers may set, on create and update (editors see them locked). */
  lockedFields?: Record<string, string[]>
  /** Turn the plugin off without removing it from the config. */
  disabled?: boolean
}

/** Skips the publish gate when the transition endpoint drives the update itself. */
export const EDITORIAL_SKIP = 'editorialSkip'
