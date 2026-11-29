'use client'

import { Popup, useDocumentInfo } from '@payloadcms/ui'
import { useCallback, useEffect, useState } from 'react'
import { DEFAULT_SHARE_LIFETIME, SHARE_LIFETIME_KEYS, SHARE_LIFETIMES, type ShareLifetime } from '@/lib/previewShare'

type Link = { id: number; url: string; expiresAt: string; createdBy: string | null }

const box: React.CSSProperties = {
  padding: 12,
  width: 340,
  maxWidth: 'calc(100vw - 32px)',
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
}
const text: React.CSSProperties = { margin: 0, fontSize: 13, lineHeight: 1.5 }
const hint: React.CSSProperties = { ...text, fontSize: 12, color: 'var(--theme-elevation-500)' }
const small = 'btn btn--style-secondary btn--size-small'
const field: React.CSSProperties = {
  fontSize: 13,
  padding: '4px 6px',
  borderRadius: 4,
  border: '1px solid var(--theme-elevation-150)',
  background: 'var(--theme-input-bg)',
  color: 'var(--theme-text)',
}

const until = (iso: string) =>
  new Date(iso).toLocaleString('de-DE', {
    day: 'numeric',
    month: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Berlin',
  })

/**
 * "Teilen" chip in the document controls (S5.25): makes a preview link for
 * this draft that works without a CMS account, valid for a chosen time, lists
 * the links still active, and withdraws one on request.
 */
export function SharePanel() {
  const { id, collectionSlug } = useDocumentInfo()
  const [lifetime, setLifetime] = useState<ShareLifetime>(DEFAULT_SHARE_LIFETIME)
  const [links, setLinks] = useState<Link[]>([])
  const [fresh, setFresh] = useState<number | null>(null)
  const [copied, setCopied] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!id || !collectionSlug) return
    const res = await fetch(`/api/preview-share/list?collection=${collectionSlug}&id=${id}`, {
      credentials: 'include',
      cache: 'no-store',
    })
    if (res.ok) setLinks(((await res.json()) as { links: Link[] }).links)
  }, [id, collectionSlug])

  useEffect(() => {
    load().catch(() => setError('Links konnten nicht geladen werden.'))
  }, [load])

  if (!id || !collectionSlug) return null // hide on the "create" screen

  const post = async (path: string, body: unknown) => {
    setBusy(true)
    setError(null)
    try {
      const res = await fetch(`/api/preview-share/${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(body),
      })
      const data = (await res.json().catch(() => null)) as { id?: number; error?: string } | null
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`)
      await load()
      return data
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Fehler')
      return null
    } finally {
      setBusy(false)
    }
  }

  const create = async () => {
    const made = await post('create', { collection: collectionSlug, id, lifetime })
    if (made?.id) setFresh(made.id)
  }

  const copy = async (link: Link) => {
    try {
      await navigator.clipboard.writeText(link.url)
      setCopied(link.id)
    } catch {
      setError('Kopieren ging nicht – bitte den Link markieren und kopieren.')
    }
  }

  const details = (
    <div style={box} data-popup-prevent-close>
      <strong style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '.05em' }}>Vorschau teilen</strong>
      <p style={hint}>
        Wer den Link hat, sieht diesen Entwurf ohne Anmeldung – im Startseiten-Hero und auf seiner eigenen Seite, immer
        im neuesten gespeicherten Stand. Andere Entwürfe zeigt er nicht.
      </p>

      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <label htmlFor="share-lifetime" style={{ ...text, fontWeight: 600 }}>
          Gültig für
        </label>
        <select
          id="share-lifetime"
          value={lifetime}
          onChange={(e) => setLifetime(e.target.value as ShareLifetime)}
          style={field}
          disabled={busy}
        >
          {SHARE_LIFETIME_KEYS.map((k) => (
            <option key={k} value={k}>
              {SHARE_LIFETIMES[k].label}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="btn btn--style-primary btn--size-small"
          style={{ margin: 0, marginLeft: 'auto' }}
          disabled={busy}
          onClick={create}
        >
          Link erstellen
        </button>
      </div>

      {links.length > 0 ? (
        <>
          <strong style={{ ...text, fontWeight: 600, marginTop: 4 }}>Aktive Links</strong>
          {links.map((l) => (
            <div
              key={l.id}
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
                padding: 8,
                borderRadius: 4,
                border: `1px solid ${l.id === fresh ? 'var(--theme-success-500)' : 'var(--theme-elevation-150)'}`,
              }}
            >
              <input
                readOnly
                value={l.url}
                aria-label="Vorschau-Link"
                onFocus={(e) => e.currentTarget.select()}
                style={{ ...field, width: '100%', fontFamily: 'monospace', fontSize: 12 }}
              />
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <span style={{ ...hint, flex: 1 }}>
                  bis {until(l.expiresAt)}
                  {l.createdBy ? ` · von ${l.createdBy}` : ''}
                </span>
                <button type="button" className={small} style={{ margin: 0 }} onClick={() => copy(l)}>
                  {copied === l.id ? 'Kopiert ✓' : 'Kopieren'}
                </button>
                <button
                  type="button"
                  className={small}
                  style={{ margin: 0, color: '#c0392b', border: '1px solid #c0392b', background: 'transparent' }}
                  disabled={busy}
                  onClick={() => post('revoke', { id: l.id })}
                >
                  Zurückziehen
                </button>
              </div>
            </div>
          ))}
        </>
      ) : (
        <p style={hint}>Noch kein aktiver Link.</p>
      )}

      {error ? <p style={{ ...text, fontSize: 12, color: '#c0392b' }}>{error}</p> : null}
    </div>
  )

  const chip = (
    <span
      title="Vorschau-Link für Leute ohne CMS-Zugang"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        height: 32,
        padding: '0 10px',
        border: '1px solid var(--theme-elevation-250)',
        borderRadius: 16,
        fontSize: 13,
        fontWeight: 600,
        whiteSpace: 'nowrap',
        color: 'var(--theme-text)',
        cursor: 'pointer',
      }}
    >
      Teilen{links.length > 0 ? ` (${links.length})` : ''}
      <span aria-hidden="true" style={{ fontSize: 10, color: 'var(--theme-elevation-500)' }}>
        ▾
      </span>
    </span>
  )

  return (
    <Popup
      button={chip}
      buttonType="custom"
      horizontalAlign="right"
      verticalAlign="bottom"
      size="fit-content"
      caret={false}
      id="preview-share"
      portalClassName="preview-share-popup"
    >
      {details}
    </Popup>
  )
}
