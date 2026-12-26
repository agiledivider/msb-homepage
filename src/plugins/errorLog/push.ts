import { type Entry, KIND_LABEL } from './entry'
import type { Push } from './pushPolicy'

/**
 * The push message (S6.12). ntfy.sh is a public service, so it says only that
 * and where something failed: no error text, no address with a slug or an id,
 * no names. Everything else is on the CMS page it links to.
 */

export type NtfyConfig = { url: string; token: string; siteUrl: string; testsOnly: boolean }

/** On a developer's machine only the test button sends; other errors there are nobody's news. */
export function ntfyConfig(env: Record<string, string | undefined>): NtfyConfig | null {
  const url = env.BACKUP_NTFY_URL
  if (!url || !URL.canParse(url)) return null
  return {
    url,
    token: env.BACKUP_NTFY_TOKEN ?? '',
    siteUrl: (env.NEXT_PUBLIC_SERVER_URL ?? '').replace(/\/+$/, ''),
    testsOnly: env.NODE_ENV !== 'production',
  }
}

const CLOCK = new Intl.DateTimeFormat('de-DE', { timeStyle: 'short', timeZone: 'Europe/Berlin' })
const NUM = new Intl.NumberFormat('de-DE')

const whereText = ({ kind, place }: Pick<Entry, 'kind' | 'place'>) =>
  kind === 'page' && place === '/' ? 'Startseite' : `${KIND_LABEL[kind]}${place ? ` ${place}` : ''}`

export function pushText(entry: Pick<Entry, 'kind' | 'place'>, push: Push, pageUrl: string): string {
  const more = `Mehr dazu im CMS: ${pageUrl}`
  if (push.kind === 'test') return `Test: Diese Nachricht kommt an, wenn auf der Website etwas schiefgeht. ${more}`
  const where = whereText(entry)
  return [
    push.kind === 'new'
      ? `Auf der Website ist ein Fehler aufgetreten (${where}).`
      : `Ein Fehler auf der Website tritt weiter auf (${where}), ${NUM.format(push.count)}-mal seit der letzten Nachricht.`,
    push.skipped > 0 ? `Davor kamen ${NUM.format(push.skipped)} andere Fehler ohne eigene Nachricht.` : '',
    push.pausedUntil
      ? `Es sind viele auf einmal: Neue Nachrichten gibt es erst wieder ab ${CLOCK.format(push.pausedUntil)} Uhr.`
      : '',
    more,
  ]
    .filter(Boolean)
    .join(' ')
}

const TIMEOUT_MS = 10_000
const PAUSES_MS = [2_000, 10_000]

export type PushDeps = { fetch: typeof fetch; sleep: (ms: number) => Promise<void> }

/** Three attempts, like the backup container. Never throws. */
export async function sendPush(config: NtfyConfig, entry: Entry, push: Push, deps: PushDeps): Promise<boolean> {
  const pageUrl = `${config.siteUrl}/admin/fehler`
  const request = {
    method: 'POST',
    headers: {
      Title: `Homepage-Fehler${URL.canParse(pageUrl) ? ` (${new URL(pageUrl).host})` : ''}`,
      Priority: push.kind === 'new' ? 'high' : 'default',
      Tags: push.kind === 'test' ? 'white_check_mark' : 'warning',
      ...(config.token ? { Authorization: `Bearer ${config.token}` } : {}),
    },
    body: pushText(entry, push, pageUrl),
  }
  for (const pause of [0, ...PAUSES_MS]) {
    if (pause > 0) await deps.sleep(pause)
    try {
      const res = await deps.fetch(config.url, { ...request, signal: AbortSignal.timeout(TIMEOUT_MS) })
      await res.body?.cancel()
      if (res.ok) return true
    } catch {
      // the next attempt, or `false`
    }
  }
  return false
}
