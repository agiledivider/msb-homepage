import { randomBytes } from 'node:crypto'
import { z } from 'zod'
import { PREVIEW_COLLECTIONS } from '@/lib/previewToken'

/**
 * Preview links an editor shares with people who have no CMS account (S5.25).
 *
 * Unlike Claude's signed 15-minute links (lib/previewToken.ts) these live as
 * rows in `preview-shares`, so an editor can withdraw one before it expires.
 * The token is 24 random bytes: unguessable, and it names nothing; the row
 * says which one draft it opens. Pure: the clock is passed in.
 */

export const SHARE_LIFETIMES = {
  '1h': { label: '1 Stunde', ms: 60 * 60 * 1000 },
  '1d': { label: '1 Tag', ms: 24 * 60 * 60 * 1000 },
  '7d': { label: '7 Tage', ms: 7 * 24 * 60 * 60 * 1000 },
} as const
export type ShareLifetime = keyof typeof SHARE_LIFETIMES
export const SHARE_LIFETIME_KEYS = Object.keys(SHARE_LIFETIMES) as [ShareLifetime, ...ShareLifetime[]]
export const DEFAULT_SHARE_LIFETIME: ShareLifetime = '1d'

export const CreateShareBody = z.object({
  collection: z.enum(PREVIEW_COLLECTIONS),
  id: z.coerce.number().int().positive(),
  lifetime: z.enum(SHARE_LIFETIME_KEYS),
})

export const newShareToken = (): string => randomBytes(24).toString('base64url')

/** Share tokens are exactly 32 base64url characters; signed links contain a dot. */
export const isShareToken = (token: string): boolean => /^[A-Za-z0-9_-]{32}$/.test(token)

export const shareExpiry = (lifetime: ShareLifetime, now: Date): Date =>
  new Date(now.getTime() + SHARE_LIFETIMES[lifetime].ms)

export const previewUrl = (base: string, token: string): string =>
  `${base.replace(/\/+$/, '')}/preview/link?t=${encodeURIComponent(token)}`
