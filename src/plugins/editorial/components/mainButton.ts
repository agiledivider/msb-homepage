'use client'

import { useAuth, useDocumentInfo, useFormFields } from '@payloadcms/ui'
import { isAhead } from '../publicationDate'

/** What the form's main button does for this user with the date the form shows (hooks/publishGate.ts decides the same). */
export function useMainButton(): { label: string; isReviewer: boolean; plannedFor: string | null } {
  const { user } = useAuth()
  const { data } = useDocumentInfo()
  const date = useFormFields(([fields]) => fields?.publishedAt?.value)
  const isReviewer = Boolean((user as { canReview?: boolean } | undefined)?.canReview)
  const inReview = data?.reviewStatus === 'in_review'
  const plannedFor = isAhead(date, new Date()) ? String(date) : null
  return { label: labelFor(isReviewer, inReview, plannedFor !== null), isReviewer, plannedFor }
}

function labelFor(isReviewer: boolean, inReview: boolean, planned: boolean): string {
  if (!isReviewer) return inReview ? 'Erneut zur Prüfung einreichen' : 'Zur Prüfung einreichen'
  if (planned) return inReview ? 'Freigeben & einplanen' : 'Einplanen'
  return inReview ? 'Freigeben & veröffentlichen' : 'Veröffentlichen'
}
