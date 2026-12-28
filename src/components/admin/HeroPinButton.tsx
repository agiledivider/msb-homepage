'use client'

import { Button, toast, useAuth, useConfig, useDocumentInfo } from '@payloadcms/ui'
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { type CmsCall, changePin, type PinStand, type PinTarget, readPin } from '@/lib/heroPinControl'

/** The CMS said no, in words meant for the editor. */
class Refused extends Error {}

const cmsCall =
  (api: string): CmsCall =>
  async (path, body) => {
    const res = await fetch(`${api}${path}`, {
      method: body ? 'POST' : 'GET',
      ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
      credentials: 'include',
      cache: 'no-store',
      signal: AbortSignal.timeout(20_000),
    })
    const answer = await res.json().catch(() => null)
    if (!res.ok || !answer) throw new Refused(answer?.errors?.[0]?.message ?? `HTTP ${res.status}`)
    return answer
  }

/** Looked up on opening, after saving, and on coming back to the tab (e.g. from the hero page). */
function usePin(call: CmsCall, target: PinTarget, savedAt: unknown) {
  const [stand, setStand] = useState<PinStand | 'loading' | 'failed'>('loading')
  const newest = useRef(0)
  const { collection, id } = target
  // biome-ignore lint/correctness/useExhaustiveDependencies: savedAt only triggers a reload after each save
  const reload = useCallback(async () => {
    newest.current += 1
    const mine = newest.current
    const found = await readPin(call, { collection, id }, new Date()).catch(() => 'failed' as const)
    if (mine === newest.current) setStand(found) // an older answer may come in later
  }, [call, collection, id, savedAt])

  useEffect(() => {
    const onReturn = () => {
      if (document.visibilityState === 'visible') void reload()
    }
    void reload()
    document.addEventListener('visibilitychange', onReturn)
    return () => {
      newest.current += 1
      document.removeEventListener('visibilitychange', onReturn)
    }
  }, [reload])
  return { stand, reload }
}

/** Sidebar of a post and an event: pin it in the start-page carousel, at once and without saving the form (S5.47). */
export function HeroPinButton() {
  const { id, collectionSlug, data } = useDocumentInfo()
  const { permissions } = useAuth()
  if (!id || (collectionSlug !== 'blog' && collectionSlug !== 'events')) return null // new, not saved yet
  if (!permissions?.globals?.heroSettings?.update) return null
  return <PinControl key={`${collectionSlug}-${id}`} collection={collectionSlug} id={id} savedAt={data?.updatedAt} />
}

function PinControl({ savedAt, ...target }: PinTarget & { savedAt: unknown }) {
  const { config } = useConfig()
  const call = useMemo(() => cmsCall(config.routes.api), [config.routes.api])
  const { stand, reload } = usePin(call, target, savedAt)
  const [busy, setBusy] = useState(false)
  const titleId = useId() // the same entry may be open in a drawer too

  const press = async (action: 'pin' | 'release') => {
    if (busy || typeof stand === 'string') return
    setBusy(true)
    try {
      const result = await changePin(call, target, action, stand, new Date())
      if (result === 'outdated') toast.warning('Hier hat sich inzwischen etwas geändert. Schau bitte noch einmal nach.')
      else toast.success(action === 'pin' ? 'Im Karussell angepinnt.' : 'Aus dem Karussell gelöst.')
    } catch (e) {
      toast.error(`Das hat nicht geklappt: ${e instanceof Refused ? e.message : 'Der Server antwortet nicht.'}`)
    }
    await reload()
    setBusy(false)
  }
  const pin = () => press('pin')
  const button = (label: string, onClick: () => void, disabled = false) => (
    <Button buttonStyle="secondary" size="medium" margin={false} disabled={busy || disabled} onClick={onClick}>
      {label}
    </Button>
  )

  return (
    <section className="field-type msb-hero-pin" aria-labelledby={titleId}>
      <h3 id={titleId}>Karussell der Startseite</h3>
      <div role="status">
        <StandText stand={stand} />
      </div>
      <div className="msb-hero-pin__buttons">
        {stand === 'failed' && button('Erneut versuchen', reload)}
        {typeof stand === 'object' && !stand.pinned && button('Im Karussell anpinnen', pin, Boolean(stand.blocked))}
        {typeof stand === 'object' && stand.pinned && stand.renewable && button('Wieder anpinnen', pin)}
        {typeof stand === 'object' && stand.pinned && button('Lösen', () => press('release'))}
      </div>
    </section>
  )
}

function StandText({ stand }: { stand: PinStand | 'loading' | 'failed' }) {
  if (stand === 'loading') return <p>Wird geladen …</p>
  if (stand === 'failed') return <p>Das ließ sich gerade nicht feststellen.</p>
  if (stand.pinned)
    return (
      <>
        {!stand.renewable && (
          <p>
            <strong>Im Karussell angepinnt</strong>
            {stand.until && ` bis ${stand.until}`}
          </p>
        )}
        {stand.problem && <p className="msb-text-hint">{stand.problem}</p>}
      </>
    )
  if (stand.blocked) return <p>Anpinnen geht nicht: {stand.blocked}</p>
  return (
    <p>
      {stand.other && <>Gerade angepinnt: {stand.other}. Dein Klick ersetzt das. </>}
      Wirkt sofort, ohne Speichern und ohne Freigabe.
    </p>
  )
}
