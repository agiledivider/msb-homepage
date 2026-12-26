import { z } from 'zod'
import { PRETIX_ORIGIN } from './pretixOrigin.mjs'

/**
 * Sign-up address of an event (S5.19), e.g. the Teckids Campdays on
 * teckids.org. Only https addresses count; anything else is treated as "no
 * sign-up address" on the site and rejected in the CMS.
 *
 * S5.4: an address of an event in the Verein's own pretix is not sent away to:
 * the event page shows the pretix order form, loaded on a click.
 */
export const SignupUrlSchema = z.string().trim().url().startsWith('https://')

export type Signup =
  | { kind: 'external'; url: string; host: string }
  /** `url` is the pretix event address, normalised to end in `/` (the widget needs that). */
  | { kind: 'pretix'; url: string; host: string }

/** Anchor of the order form on the event page; the hero's button jumps there. */
export const PRETIX_ANCHOR = 'tickets'

/** The sign-up address and its readable host ("teckids.org"), or undefined. */
export function eventSignup(raw: string | null | undefined): Signup | undefined {
  const parsed = SignupUrlSchema.safeParse(raw)
  if (!parsed.success) return undefined
  const u = new URL(parsed.data)
  const host = u.hostname.replace(/^www\./, '')
  const pretixPath = pretixEventPath(u)
  return pretixPath
    ? { kind: 'pretix', url: `${PRETIX_ORIGIN}${pretixPath}`, host }
    : { kind: 'external', url: parsed.data, host }
}

/**
 * `/<organizer>/<event>/` (or `/<organizer>/<event>/<date id>/` for one date
 * of an event series) on the Verein's pretix, else undefined. The organizer
 * page alone or a shop sub-page (cart, order) is no event to embed.
 */
function pretixEventPath(u: URL): string | undefined {
  if (u.origin !== PRETIX_ORIGIN) return undefined
  const parts = u.pathname.split('/').filter(Boolean)
  const [, , dateId] = parts
  const seriesDate = parts.length === 3 && dateId !== undefined && /^\d+$/.test(dateId)
  if (parts.length !== 2 && !seriesDate) return undefined
  return `/${parts.join('/')}/`
}

/** Payload field validator: empty is fine, otherwise a full https address. */
export function validateSignupUrl(value: string | null | undefined): true | string {
  if (!value?.trim()) return true
  return SignupUrlSchema.safeParse(value).success
    ? true
    : 'Bitte eine vollständige Adresse mit https:// eingeben, z. B. https://teckids.org/anmeldung'
}
