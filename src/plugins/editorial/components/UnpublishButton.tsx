'use client'

import { UnpublishButton as PayloadUnpublishButton, useAuth } from '@payloadcms/ui'

/** Payload's "unpublish" menu entry, for reviewers only: the server refuses it for editors (S2.10). */
export function UnpublishButton() {
  const { user } = useAuth()
  return (user as { canReview?: boolean } | undefined)?.canReview ? <PayloadUnpublishButton /> : null
}
