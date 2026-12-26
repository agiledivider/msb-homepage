'use client'

import { Popup, useDocumentInfo } from '@payloadcms/ui'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import { berlinMoment } from '@/lib/eventTime'
import type { ScheduledPublication } from '@/payload-types'
import { useMainButton } from './mainButton'

type Tone = 'neutral' | 'review' | 'rejected' | 'live' | 'planned'

const TONE: Record<Tone, string> = {
  neutral: 'var(--theme-elevation-500)',
  review: '#b7791f',
  rejected: '#c0392b',
  live: 'var(--theme-success-500)',
  planned: '#2b6cb0',
}

const box: React.CSSProperties = {
  padding: 12,
  width: 300,
  maxWidth: 'calc(100vw - 32px)',
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
}
const text: React.CSSProperties = { margin: 0, fontSize: 13, lineHeight: 1.5 }
/** Rejecting is the one destructive step here, so its buttons are red. */
const rejectButton: React.CSSProperties = { margin: 0, border: `1px solid ${TONE.rejected}` }
const hint: React.CSSProperties = { ...text, fontSize: 12, color: 'var(--theme-elevation-500)' }

type Doc = Record<string, unknown>
type State = { tone: Tone; label: string; lines: string[] }

/** What state is the version in this form, and is something else online meanwhile? */
function describe(doc: Doc | undefined, hasPublishedDoc: boolean, hasNewerDraft: boolean): State {
  const status = (doc?.reviewStatus as string | undefined) ?? 'draft'
  const live = hasPublishedDoc
    ? 'Die veröffentlichte Version bleibt online, bis die Änderungen freigegeben sind.'
    : 'Noch nicht online.'

  if (status === 'in_review') {
    const at = doc?.submittedAt ? berlinMoment(String(doc.submittedAt)) : null
    return {
      tone: 'review',
      label: 'In Prüfung',
      lines: [`${at ? `Eingereicht am ${at}.` : 'Nach dem Einreichen geändert.'} ${live}`],
    }
  }
  if (status === 'changes_requested') {
    return {
      tone: 'rejected',
      label: 'Abgelehnt',
      lines: ['Überarbeiten und erneut zur Prüfung einreichen.', live],
    }
  }
  if (doc?._status === 'published' && !hasNewerDraft) {
    return { tone: 'live', label: 'Veröffentlicht', lines: ['Diese Version ist online.'] }
  }
  return { tone: 'neutral', label: 'Entwurf', lines: [live] }
}

/** The same with an approved version waiting for its time (S5.22): this one, or one behind a newer draft. */
function describePlanned(plan: ScheduledPublication, doc: Doc | undefined, state: State): State {
  const at = berlinMoment(plan.publishAt)
  if (plan.problem) {
    const why =
      plan.problem === 'missing'
        ? 'Die freigegebene Version gibt es nicht mehr. Bitte noch einmal freigeben.'
        : 'Das CMS versucht es jede Minute wieder.'
    return { tone: 'rejected', label: 'Planung fehlgeschlagen', lines: [`Sollte am ${at} online gehen. ${why}`] }
  }
  if (doc?._status === 'published') {
    return { tone: 'planned', label: 'Geplant', lines: [`Eine freigegebene Änderung geht am ${at} online.`] }
  }
  if (doc?.reviewStatus === 'approved') {
    const meanwhile = plan.replacesLive
      ? 'Bis dahin bleibt die bisherige Version online.'
      : 'Bis dahin ist der Eintrag nicht auf der Website.'
    return { tone: 'planned', label: 'Geplant', lines: [`Geht am ${at} online.`, meanwhile] }
  }
  return {
    tone: state.tone,
    label: `Geplant + ${state.label}`,
    lines: [
      `Die freigegebene Version geht am ${at} online.`,
      'Diese Änderung wartet und braucht eine eigene Freigabe.',
    ],
  }
}

/** The plan for this entry, if there is one; `reload` after changing it. */
function useSchedule(slug: string | undefined, id: string | number | undefined, updatedAt: unknown) {
  const [plan, setPlan] = useState<ScheduledPublication | null>(null)
  // biome-ignore lint/correctness/useExhaustiveDependencies: updatedAt only triggers a reload after each save
  const reload = useCallback(async () => {
    if (!slug || id === undefined) return
    const query = `where[docCollection][equals]=${slug}&where[docId][equals]=${id}&limit=1&depth=0`
    const res = await fetch(`/api/scheduled-publications?${query}`, { credentials: 'include' }).catch(() => null)
    setPlan(res?.ok ? ((await res.json()).docs?.[0] ?? null) : null)
  }, [slug, id, updatedAt])
  useEffect(() => {
    void reload()
  }, [reload])
  return { plan, reload }
}

type Version = { id: string | number; version?: { _status?: string } }

/**
 * Which two versions to compare: the newest version against the last
 * *published* one before it — a new draft against what is online, or the live
 * version against the publication it replaced. Null when there is nothing to
 * compare (never published, or published only once with no draft since).
 */
function usePublishedComparison(slug: string | undefined, id: string | number | undefined, updatedAt: unknown) {
  const [pair, setPair] = useState<{ from: Version['id']; to: Version['id']; toIsDraft: boolean } | null>(null)
  // biome-ignore lint/correctness/useExhaustiveDependencies: updatedAt only triggers a reload after each save
  useEffect(() => {
    if (!slug || id === undefined) return
    let cancelled = false
    const base = `/api/${slug}/versions?where[parent][equals]=${id}&sort=-updatedAt&depth=0`
    const load = (q: string) =>
      fetch(`${base}${q}`, { credentials: 'include' })
        .then((r) => (r.ok ? r.json() : { docs: [] }))
        .then((d: { docs?: Version[] }) => d.docs ?? [])
    Promise.all([load('&limit=1'), load('&limit=2&where[version._status][equals]=published')])
      .then(([[latest], published]) => {
        if (cancelled || !latest) return
        const from = published.find((v) => v.id !== latest.id)
        setPair(from ? { from: from.id, to: latest.id, toIsDraft: latest.version?._status !== 'published' } : null)
      })
      .catch(() => !cancelled && setPair(null))
    return () => {
      cancelled = true
    }
  }, [slug, id, updatedAt])
  return pair
}

/**
 * "Redaktion" status chip in the document controls bar (it stays in reach while
 * the live preview is open, unlike the sidebar). Its popup shows the state of the version in the form
 * (Entwurf / In Prüfung / Abgelehnt + reason / Veröffentlicht / Geplant), what the main
 * button does for this user, a diff link when a newer draft differs from the
 * live version, and — for reviewers — rejecting with a required reason and
 * taking back a planned publication.
 * Submitting and publishing happen only through the main button (it saves the
 * form; the publish gate decides what it means, see hooks/publishGate.ts).
 */
export function ReviewPanel() {
  const { id, collectionSlug, data, hasPublishedDoc, unpublishedVersionCount } = useDocumentInfo()
  const { label: buttonLabel, isReviewer, plannedFor } = useMainButton()
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)

  const updatedAt = (data as { updatedAt?: unknown } | undefined)?.updatedAt
  const compare = usePublishedComparison(collectionSlug, id, updatedAt)
  const { plan, reload: reloadPlan } = useSchedule(collectionSlug, id, updatedAt)

  if (!id || !collectionSlug) return null // hide on the "create" screen

  const doc = data as Doc | undefined
  const hasNewerDraft = hasPublishedDoc && unpublishedVersionCount > 0
  const ownState = describe(doc, hasPublishedDoc, hasNewerDraft)
  const state = plan ? describePlanned(plan, doc, ownState) : ownState
  const status = doc?.reviewStatus as string | undefined
  const reviewNote = typeof doc?.reviewNote === 'string' ? doc.reviewNote : ''

  const transition = async (body: Record<string, unknown>) => {
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/editorial/transition', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ collection: collectionSlug, id, ...body }),
      })
      if (!res.ok) {
        const message = (await res.json().catch(() => null))?.error || `HTTP ${res.status}`
        throw new Error(res.status === 409 ? `${message} Lade dazu die Seite neu.` : message)
      }
      setRejecting(false)
      setReason('')
      router.refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Fehler')
    } finally {
      setBusy(false)
    }
  }
  // `version`: the one in this form; the server refuses if there is a newer one
  const reject = () => transition({ action: 'request-changes', note: reason, version: doc?.updatedAt })
  const cancelPlan = async () => {
    await transition({ action: 'cancel-schedule' })
    await reloadPlan()
  }

  const buttonHint = isReviewer
    ? `„${buttonLabel}“ speichert und stellt diese Version ${plannedFor ? `am ${berlinMoment(plannedFor)}` : 'sofort'} online.`
    : `„${buttonLabel}“ speichert und gibt den Entwurf an die Redaktion. Online geht er erst nach der Freigabe${plannedFor ? ` und frühestens am ${berlinMoment(plannedFor)}` : ''}.`

  // data-popup-prevent-close: the popup closes on any button click inside it,
  // which would hide the rejection form the moment it opens.
  const details = (
    <div style={box} data-popup-prevent-close>
      <strong style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '.05em' }}>Redaktion</strong>

      {state.tone === 'rejected' && reviewNote ? (
        <p style={{ ...text, borderLeft: `3px solid ${TONE.rejected}`, paddingLeft: 8 }}>
          <strong>Grund:</strong> {reviewNote}
        </p>
      ) : null}
      {state.lines.map((l) => (
        <p key={l} style={hint}>
          {l}
        </p>
      ))}

      {compare ? (
        <a
          href={`/admin/collections/${collectionSlug}/${id}/versions/${compare.to}?versionFrom=${compare.from}`}
          className="btn btn--style-secondary btn--size-small"
          style={{ margin: 0, textAlign: 'center' }}
        >
          {compare.toIsDraft ? 'Vergleich mit der Online-Version' : 'Vergleich mit der vorherigen Veröffentlichung'}
        </a>
      ) : null}

      <p style={hint}>{buttonHint}</p>

      {isReviewer && plan ? (
        <button
          type="button"
          className="btn btn--style-secondary btn--size-small"
          style={{ margin: 0 }}
          disabled={busy}
          onClick={cancelPlan}
        >
          Planung aufheben
        </button>
      ) : null}

      {isReviewer && status === 'in_review' ? (
        rejecting ? (
          <>
            <label htmlFor="review-reason" style={{ ...text, fontWeight: 600 }}>
              Grund der Ablehnung (sieht die Autorin / der Autor)
            </label>
            <textarea
              id="review-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              style={{
                width: '100%',
                fontSize: 13,
                padding: 6,
                borderRadius: 4,
                border: '1px solid var(--theme-elevation-150)',
              }}
            />
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn btn--style-primary btn--size-small"
                style={{ ...rejectButton, background: TONE.rejected, color: '#fff' }}
                disabled={busy || !reason.trim()}
                onClick={reject}
              >
                Ablehnen &amp; zurückgeben
              </button>
              <button
                type="button"
                className="btn btn--style-secondary btn--size-small"
                style={{ margin: 0 }}
                disabled={busy}
                onClick={() => setRejecting(false)}
              >
                Abbrechen
              </button>
            </div>
          </>
        ) : (
          <button
            type="button"
            className="btn btn--style-secondary btn--size-small"
            style={{ ...rejectButton, background: 'transparent', color: TONE.rejected }}
            disabled={busy}
            onClick={() => setRejecting(true)}
          >
            Ablehnen…
          </button>
        )
      ) : null}

      {error ? <p style={{ ...text, fontSize: 12, color: TONE.rejected }}>{error}</p> : null}
    </div>
  )

  const chip = (
    <span
      title={state.tone === 'rejected' && reviewNote ? `Abgelehnt: ${reviewNote}` : `Redaktion: ${state.label}`}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        height: 32,
        padding: '0 10px',
        border: `1px solid ${TONE[state.tone]}`,
        borderRadius: 16,
        fontSize: 13,
        fontWeight: 600,
        whiteSpace: 'nowrap',
        color: 'var(--theme-text)',
        cursor: 'pointer',
      }}
    >
      <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 4, background: TONE[state.tone] }} />
      {state.label}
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
      id="editorial-review"
      portalClassName="editorial-review-popup"
    >
      {details}
    </Popup>
  )
}
