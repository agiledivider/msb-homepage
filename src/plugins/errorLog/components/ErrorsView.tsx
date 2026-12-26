import { DefaultTemplate } from '@payloadcms/next/templates'
import { Gutter } from '@payloadcms/ui'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'
import type { CSSProperties } from 'react'
import { isCmsUser } from '@/access/admin'
import { isAdmin } from '@/access/roles'
import { box, fmtWhen } from '@/components/admin/viewParts'
import { type Entry, KIND_LABEL } from '../entry'
import type { Overview } from '../errorLog'
import { KEEP_DAYS } from '../files'
import type { ErrorGroup } from '../groups'
import { errorLog } from '../instance'
import { TestErrorButton } from './TestErrorButton'

const NUM = new Intl.NumberFormat('de-DE')
const MAX_SHOWN = 100

const quiet: CSSProperties = { color: 'var(--theme-elevation-600)' }
const breakable: CSSProperties = { overflowWrap: 'anywhere' }

/** "Seite GET /events/lasercutter", "Hintergrundaufgabe series dates" */
const requested = ({ kind, method, path, place }: Entry) =>
  [KIND_LABEL[kind], method, path ?? place].filter(Boolean).join(' ')

/** Of a failed query the cause says what is wrong; the query itself stands in the details. */
const headline = ({ message, cause }: Entry) => (cause && message.includes('Failed query:') ? cause : message)

function Occurrence({ entry }: { entry: Entry }) {
  const facts = [
    `Kennung ${entry.id}`,
    entry.digest && `Digest ${entry.digest}`,
    entry.version && `Version ${entry.version}`,
  ].filter(Boolean)
  return (
    <li style={{ margin: '0 0 8px', ...breakable }}>
      {fmtWhen(entry.at)}, {requested(entry)}
      <br />
      <span style={quiet}>{facts.join(' · ')}</span>
    </li>
  )
}

function ErrorRow({ group }: { group: ErrorGroup }) {
  const [entry] = group.latest
  const often = group.count > 1
  return (
    <li style={{ borderTop: '1px solid var(--theme-elevation-150)' }}>
      <details>
        <summary style={{ cursor: 'pointer', padding: '14px 0', ...breakable }}>
          <strong>{requested(entry)}</strong>
          {often ? <strong> · {NUM.format(group.count)}-mal</strong> : null}
          <span style={{ display: 'block', margin: '4px 0 0 1em' }}>
            {headline(entry)}
            <span style={{ display: 'block', ...quiet }}>
              {often ? `zuletzt ${fmtWhen(group.last)}, zuerst ${fmtWhen(group.first)}` : fmtWhen(group.last)}
            </span>
          </span>
        </summary>
        <div style={{ margin: '0 0 20px 1em' }}>
          <p style={{ margin: '0 0 8px', ...breakable }}>
            {entry.name}: {entry.message}
            {entry.cause ? `, Ursache: ${entry.cause}` : null}
          </p>
          {entry.stack.length > 0 ? (
            // biome-ignore lint/a11y/noNoninteractiveTabindex: scrolls sideways, so the keyboard has to reach it (WCAG 2.1.1)
            <pre tabIndex={0} style={{ overflowX: 'auto', padding: 12, background: 'var(--theme-elevation-50)' }}>
              {entry.stack.join('\n')}
            </pre>
          ) : null}
          <p style={{ margin: '12px 0 8px' }}>
            {group.count > group.latest.length ? `Die letzten ${group.latest.length} Male:` : 'Aufgetreten:'}
          </p>
          <ul style={{ margin: 0, paddingLeft: 20 }}>
            {group.latest.map((e) => (
              <Occurrence key={`${e.id}-${e.at}`} entry={e} />
            ))}
          </ul>
        </div>
      </details>
    </li>
  )
}

function PushNote({ push }: { push: Overview['push'] }) {
  if (!push.configured)
    return (
      <p style={box('info')}>
        Hier ist keine Adresse für Push-Nachrichten eingerichtet (BACKUP_NTFY_URL fehlt). Neue Fehler stehen nur auf
        dieser Seite.
      </p>
    )
  if (push.last && !push.last.ok)
    return (
      <p style={box('warn')}>
        Die letzte Push-Nachricht ({fmtWhen(push.last.at)}) konnte nicht verschickt werden. Bitte den ntfy-Kanal prüfen.
      </p>
    )
  if (push.testsOnly)
    return (
      <p style={box('info')}>Auf diesem Rechner verschickt nur der Testknopf eine Nachricht, andere Fehler nicht.</p>
    )
  return null
}

function Errors({ overview, apiRoute }: { overview: Overview; apiRoute: string }) {
  const { groups, omitted, writeFailed, push } = overview
  return (
    <>
      {writeFailed ? (
        <p style={box('error')}>
          <strong>Fehler lassen sich gerade nicht aufzeichnen.</strong> Vermutlich ist der Speicher des Servers voll.
          Die Liste ist deshalb unvollständig; alles steht weiter in der Ausgabe des Servers.
        </p>
      ) : null}
      <PushNote push={push} />
      <TestErrorButton apiRoute={apiRoute} />
      {omitted > 0 ? (
        <p style={box('warn')}>
          Es gab so viele Fehler, dass {omitted === 1 ? 'einer' : NUM.format(omitted)} davon hier nicht aufgeführt{' '}
          {omitted === 1 ? 'ist' : 'sind'}. Sie stehen nur in der Ausgabe des Servers.
        </p>
      ) : null}
      {groups.length === 0 ? (
        <p>Keine Fehler in den letzten {KEEP_DAYS} Tagen.</p>
      ) : (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, borderBottom: '1px solid var(--theme-elevation-150)' }}>
          {groups.slice(0, MAX_SHOWN).map((group) => (
            <ErrorRow key={group.group} group={group} />
          ))}
        </ul>
      )}
      {groups.length > MAX_SHOWN ? (
        <p style={{ marginTop: 16 }}>
          Gezeigt werden die neuesten {MAX_SHOWN} von {NUM.format(groups.length)} verschiedenen Fehlern.
        </p>
      ) : null}
      <p style={{ marginTop: 16, ...quiet }}>
        Fehler auf dem Server aus den letzten {KEEP_DAYS} Tagen, ältere werden gelöscht. Gleiche Fehler stehen zusammen.
        Passwörter, Zugangsschlüssel und persönliche Daten werden vor dem Speichern entfernt, soweit sie erkennbar sind.
      </p>
    </>
  )
}

/** /admin/fehler: what failed on the server, for admins only (S6.12). */
export async function ErrorsView({ initPageResult, params, searchParams }: AdminViewServerProps) {
  const { req, locale, permissions, visibleEntities } = initPageResult
  const { admin, api } = req.payload.config.routes
  // Opened from a push message on a phone that isn't signed in: sign in, then come back.
  if (!isCmsUser(req.user)) redirect(`${admin}/login?redirect=${encodeURIComponent(`${admin}/fehler`)}`)

  const allowed = isAdmin(req.user)
  const overview = allowed ? errorLog()?.overview() : undefined

  return (
    <DefaultTemplate
      i18n={req.i18n}
      locale={locale}
      params={params}
      payload={req.payload}
      permissions={permissions}
      searchParams={searchParams}
      user={req.user ?? undefined}
      visibleEntities={visibleEntities}
    >
      <Gutter>
        <h1 style={{ margin: '24px 0 16px' }}>Fehler</h1>
        {!allowed ? (
          <p style={box('info')}>Diese Seite ist nur für Admins.</p>
        ) : overview ? (
          <Errors overview={overview} apiRoute={api} />
        ) : (
          <p style={box('info')}>Hier werden keine Fehler aufgezeichnet.</p>
        )}
      </Gutter>
    </DefaultTemplate>
  )
}
