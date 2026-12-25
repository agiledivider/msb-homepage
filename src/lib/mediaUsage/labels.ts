import type { UsageState } from './find'

export const STATE_LABELS: Record<Exclude<UsageState, 'live'>, string> = {
  offline: 'Entwurf',
  draftOnly: 'Nur im neuen Entwurf',
  liveOnly: 'Noch online, im neuen Entwurf entfernt',
}

export const usageDay = (iso: string) =>
  new Date(iso).toLocaleDateString('de-DE', { dateStyle: 'medium', timeZone: 'Europe/Berlin' })
