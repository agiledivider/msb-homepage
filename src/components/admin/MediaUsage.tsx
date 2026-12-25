'use client'

import { Pill, useConfig, useDocumentInfo } from '@payloadcms/ui'
import { formatAdminURL } from 'payload/shared'
import { useEffect, useState } from 'react'
import type { MediaUsageAnswer } from '@/endpoints/mediaUsage'
import type { MediaUsage as Usage, UsageState } from '@/lib/mediaUsage/find'

const STATE_LABELS: Record<Exclude<UsageState, 'live'>, string> = {
  offline: 'Entwurf',
  draftOnly: 'Nur im neuen Entwurf',
  liveOnly: 'Noch online, im neuen Entwurf entfernt',
}

const day = (iso: string) =>
  new Date(iso).toLocaleDateString('de-DE', { dateStyle: 'medium', timeZone: 'Europe/Berlin' })

function UsageRow({ usage }: { usage: Usage }) {
  const { config } = useConfig()
  const { slug, id, kind, title, date, state } = usage
  const href = formatAdminURL({
    adminRoute: config.routes.admin,
    path: id === undefined ? `/globals/${slug}` : `/collections/${slug}/${id}`,
  })
  return (
    <li>
      <span className="msb-media-usage__kind">{kind}</span>
      {/* A new tab: this form, or the one below this drawer, may hold unsaved input. */}
      <a href={href} target="_blank" rel="noreferrer">
        {title}
        {date && `, ${day(date)}`} ↗
      </a>
      {state !== 'live' && (
        <Pill size="small" pillStyle="warning">
          {STATE_LABELS[state]}
        </Pill>
      )}
    </li>
  )
}

/** "Verwendet in" below the fields of a medium (S9.8); looked up on opening and on coming back to the tab. */
export function MediaUsage() {
  const { id } = useDocumentInfo()
  const { config } = useConfig()
  const [answer, setAnswer] = useState<MediaUsageAnswer | 'loading' | 'failed'>('loading')

  useEffect(() => {
    if (!id) return
    let latest: AbortController | undefined
    const load = async () => {
      latest?.abort()
      const current = new AbortController()
      latest = current
      const signal = AbortSignal.any([current.signal, AbortSignal.timeout(20_000)])
      try {
        const res = await fetch(`${config.routes.api}/media/${id}/usages`, { credentials: 'include', signal })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const found = (await res.json()) as MediaUsageAnswer
        if (!current.signal.aborted) setAnswer(found)
      } catch {
        if (!current.signal.aborted) setAnswer('failed')
      }
    }
    const onReturn = () => {
      if (document.visibilityState === 'visible') load()
    }
    setAnswer('loading')
    load()
    document.addEventListener('visibilitychange', onReturn)
    return () => {
      latest?.abort()
      document.removeEventListener('visibilitychange', onReturn)
    }
  }, [id, config.routes.api])

  if (!id) return null // a new medium, not saved yet

  return (
    <section className="msb-media-usage" aria-labelledby="media-usage-title" aria-live="polite">
      <h3 id="media-usage-title">Verwendet in</h3>
      {answer === 'loading' && <p>Wird gesucht …</p>}
      {answer === 'failed' && (
        <p>Das ließ sich gerade nicht feststellen. Lade die Seite neu, bevor du das Medium änderst oder löschst.</p>
      )}
      {typeof answer === 'object' && <Usages {...answer} />}
    </section>
  )
}

function Usages({ usages, hidden }: MediaUsageAnswer) {
  if (!usages.length && !hidden) return <p>Wird nirgends verwendet.</p>
  return (
    <>
      <ul>
        {usages.map((usage) => (
          <UsageRow key={`${usage.slug}-${usage.id}`} usage={usage} />
        ))}
      </ul>
      {hidden > 0 && (
        <p>
          {usages.length > 0 ? 'Und in' : 'In'} {hidden === 1 ? 'einem Eintrag' : `${hidden} Einträgen`}, die du nicht
          sehen darfst.
        </p>
      )}
    </>
  )
}
