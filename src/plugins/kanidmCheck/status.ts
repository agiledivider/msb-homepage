/**
 * What the nightly check with Kanidm (S2.15) remembers, when it is due, and
 * what admins read about it on the CMS start page. Pure; the clock comes in.
 */
import { berlinTime, lastBerlinHour } from '@/lib/eventTime'

export const FAILURE_REASONS = [
  'unreachable',
  'token-refused',
  'bad-answer',
  'groups-missing',
  'no-members',
  'too-many',
  'role-missing',
  'save-failed',
] as const
export type FailureReason = (typeof FAILURE_REASONS)[number]

/** A check that must change nothing. `detail` holds group names or counts only, never a person or the token. */
export class CheckFailed extends Error {
  override name = 'CheckFailed'
  constructor(
    readonly reason: FailureReason,
    readonly detail: string | null = null,
  ) {
    super(detail ? `${reason}: ${detail}` : reason)
  }
}

export type CheckStatus = {
  lastOkAt?: string | null
  /** The first failure since the last success; empty when the last run worked. */
  failingSince?: string | null
  failure?: FailureReason | null
  failureDetail?: string | null
}

const CHECK_HOUR = 3
/** Runs are hourly, so hours without a result after 03:00 mean the check isn't running. */
const OVERDUE_AFTER_MS = 3 * 60 * 60_000

/** True until a check has succeeded since the most recent 03:00 in Berlin. */
export const isDue = (lastOkAt: string | null | undefined, now: Date): boolean =>
  !lastOkAt || Date.parse(lastOkAt) < lastBerlinHour(CHECK_HOUR, now).getTime()

const isOverdue = (lastOkAt: string | null | undefined, now: Date): boolean =>
  isDue(lastOkAt, now) && (!lastOkAt || now.getTime() - lastBerlinHour(CHECK_HOUR, now).getTime() > OVERDUE_AFTER_MS)

const GUIDE = 'Anleitung: DEPLOY.md, „Nightly check“.'
const RETRY = 'Die Prüfung läuft stündlich von selbst noch einmal.'

/** What happened, and what the admin does about it. */
function explain(reason: FailureReason, detail: string): { what: string; todo: string } {
  switch (reason) {
    case 'unreachable':
      return { what: 'Kanidm war nicht erreichbar.', todo: `${RETRY} Bleibt der Hinweis, prüfe, ob Kanidm läuft.` }
    case 'token-refused':
      return {
        what: 'Kanidm lehnt den Token des Dienstkontos ab, er ist abgelaufen oder falsch.',
        todo: `Erzeuge einen neuen Token und trage ihn auf dem Server als KANIDM_CHECK_TOKEN ein. ${GUIDE}`,
      }
    case 'bad-answer':
      return {
        what: 'Kanidm hat unvollständig oder unerwartet geantwortet.',
        todo: `${RETRY} Bleibt der Hinweis, prüfe die Rechte des Dienstkontos. ${GUIDE}`,
      }
    case 'groups-missing':
      return {
        what: `Diese Gruppen fehlen in Kanidm oder sind für das Dienstkonto nicht lesbar: ${detail}.`,
        todo: `Prüfe, ob es die Gruppen gibt und ob das Dienstkonto seine Rechte hat. ${GUIDE}`,
      }
    case 'no-members':
      return {
        what: 'Laut Kanidm ist niemand in den CMS-Gruppen.',
        todo: 'Prüfe in Kanidm, wer in den Gruppen sein soll.',
      }
    case 'too-many':
      return {
        what: `${detail} Konten hätten auf einmal ihren Zugang verloren.`,
        todo: 'Prüfe die Gruppen in Kanidm. Ist es so gewollt, lösche die Konten unter Verwaltung → Benutzer.',
      }
    case 'role-missing':
      return { what: `Im CMS fehlt die Rolle ${detail}.`, todo: 'Lege sie unter Verwaltung → Rollen wieder an.' }
    case 'save-failed':
      return {
        what: 'Das Ergebnis konnte nicht gespeichert werden.',
        todo: `${RETRY} Bleibt der Hinweis, sieh ins Log des Servers.`,
      }
    default:
      return reason satisfies never
  }
}

export type Notice = { title: string; lines: string[] }

/** The notice for admins, or null when all is well (or Kanidm isn't used at all). */
export function checkNotice(
  { kanidm, configured }: { kanidm: boolean; configured: boolean },
  status: CheckStatus,
  now: Date,
): Notice | null {
  if (!kanidm) return null
  if (!configured) {
    return {
      title: 'Die nächtliche Prüfung mit Kanidm ist nicht eingerichtet',
      lines: [
        'Wer in Kanidm aus den CMS-Gruppen entfernt wird, kann im CMS angemeldet bleiben, und seine KI-Zugänge funktionieren weiter.',
        `Richte das Dienstkonto ein. ${GUIDE} Bis dahin: Konten zusätzlich unter Verwaltung → Benutzer löschen.`,
      ],
    }
  }
  const lastOk = status.lastOkAt
    ? `Zuletzt geklappt: ${berlinTime(status.lastOkAt)}.`
    : 'Die Prüfung hat noch nie geklappt.'
  const effect = 'Niemand hat dadurch Zugang verloren, aber Änderungen aus Kanidm kommen gerade nicht im CMS an.'
  if (status.failure) {
    const { what, todo } = explain(status.failure, status.failureDetail ?? '')
    const since = status.failingSince ? `Seit ${berlinTime(status.failingSince)}. ` : ''
    return {
      title: 'Die nächtliche Prüfung mit Kanidm ist fehlgeschlagen',
      lines: [`${what} ${since}${lastOk}`, effect, todo],
    }
  }
  if (!isOverdue(status.lastOkAt, now)) return null
  return {
    title: 'Die nächtliche Prüfung mit Kanidm ist überfällig',
    lines: [
      lastOk,
      effect,
      'Nach einem Neustart der Website läuft sie innerhalb weniger Minuten. Bleibt der Hinweis, sieh ins Log des Servers.',
    ],
  }
}
