'use client'

import { toast } from '@payloadcms/ui'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

type Props = {
  collectionSlug: string
  id: string | number
  /** The version this card shows; the server approves no other. */
  version: string
  /** Changed after it was submitted: approving is only possible in the document. */
  openFirst: boolean
  /** Its publication date is still ahead: approving plans it. */
  planned: boolean
}

/** Per-item reviewer actions on the dashboard: jump to the diff, or approve &
 *  publish (or plan) right from the overview (no need to open the document). */
export function DashboardActions({ collectionSlug, id, version, openFirst, planned }: Props) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)

  const openDiff = async () => {
    setBusy(true)
    try {
      const res = await fetch(
        `/api/${collectionSlug}/versions?where[parent][equals]=${id}&limit=1&sort=-updatedAt&depth=0`,
        { credentials: 'include' },
      )
      const data = await res.json()
      const versionId = data?.docs?.[0]?.id
      window.location.href = versionId
        ? `/admin/collections/${collectionSlug}/${id}/versions/${versionId}`
        : `/admin/collections/${collectionSlug}/${id}/versions`
    } catch {
      setBusy(false)
    }
  }

  const publish = async () => {
    setBusy(true)
    try {
      const res = await fetch('/api/editorial/transition', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ collection: collectionSlug, id, action: 'approve', version }),
      })
      if (!res.ok) {
        // our own refusals say `error`, Payload's (e.g. a missing required field) `errors`
        const body = await res.json().catch(() => null)
        throw new Error(body?.error ?? body?.errors?.[0]?.message)
      }
    } catch (e) {
      // a toast, because the refresh below may take this card away
      const reason = e instanceof Error && e.message
      toast.error(reason || 'Das hat nicht geklappt. Bitte versuche es noch einmal.')
    } finally {
      router.refresh() // an approved item drops out of the queue, a changed one shows its new version
      setBusy(false)
    }
  }

  return (
    <span style={{ display: 'inline-flex', gap: 6, flexShrink: 0 }}>
      <button
        type="button"
        onClick={openDiff}
        disabled={busy}
        className="btn btn--style-secondary btn--size-small"
        style={{ margin: 0 }}
      >
        Diff
      </button>
      {openFirst ? (
        <a
          href={`/admin/collections/${collectionSlug}/${id}`}
          className="btn btn--style-primary btn--size-small"
          style={{ margin: 0 }}
        >
          Öffnen &amp; prüfen
        </a>
      ) : (
        <button
          type="button"
          onClick={publish}
          disabled={busy}
          className="btn btn--style-primary btn--size-small"
          style={{ margin: 0 }}
        >
          {planned ? 'Freigeben & einplanen' : 'Freigeben & veröffentlichen'}
        </button>
      )}
    </span>
  )
}
