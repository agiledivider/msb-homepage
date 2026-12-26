import type { CSSProperties } from 'react'

/** What our own CMS views (Backups, Fehler) share. */

const BERLIN = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Berlin' })
export const fmtWhen = (when: string | number) => `${BERLIN.format(new Date(when))} Uhr`

export const box = (tone: 'info' | 'warn' | 'error'): CSSProperties => ({
  padding: '12px 16px',
  borderRadius: 4,
  margin: '0 0 20px',
  border: '1px solid',
  borderColor:
    tone === 'info' ? 'var(--theme-elevation-150)' : `var(--theme-${tone === 'warn' ? 'warning' : 'error'}-500)`,
  background:
    tone === 'info' ? 'var(--theme-elevation-50)' : `var(--theme-${tone === 'warn' ? 'warning' : 'error'}-50)`,
})
