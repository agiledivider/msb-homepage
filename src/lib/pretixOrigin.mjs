/**
 * The Verein's own pretix (S5.4): self-hosted at Hetzner, organizer `msb`
 * (msb-datenschutz `dienste/pretix.md`). A sign-up address on this origin turns
 * into the embedded order form on the event page; the CSP allows exactly this
 * origin, and only that page loads anything from it (after a click).
 * Plain `.mjs` so `securityHeaders.mjs` (imported by next.config) can use it.
 */
export const PRETIX_ORIGIN = 'https://tickets.makerspacebonn.de'
