import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { EventArticle } from '@/components/Article'
import { eventSignup, validateSignupUrl } from '@/lib/eventSignup'
import { eventToFace } from '@/lib/mappers'
import type { Event } from '@/payload-types'

// S5.19: the start page invites to an event the way that event actually works.

const anEvent = (overrides: Partial<Event> = {}): Event =>
  ({
    id: 7,
    title: 'Teckids Campdays',
    slug: 'teckids-campdays-2026-12-28',
    date: '2026-12-28T12:00:00.000Z',
    timeLabel: 'ab 10',
    updatedAt: '2026-11-26T00:00:00.000Z',
    createdAt: '2026-11-26T00:00:00.000Z',
    ...overrides,
  }) as Event

describe('hero face invitation', () => {
  it.each([
    // [case, overrides, note, primary, secondary]
    [
      'untouched event (as today)',
      {},
      'kostenlos ✦',
      ['Platz sichern', '/events/teckids-campdays-2026-12-28'],
      '/events',
    ],
    [
      'free, explicit',
      { free: true },
      'kostenlos ✦',
      ['Platz sichern', '/events/teckids-campdays-2026-12-28'],
      '/events',
    ],
    [
      'not free, no sign-up',
      { free: false },
      undefined,
      ['Zum Termin', '/events/teckids-campdays-2026-12-28'],
      '/events',
    ],
    [
      'not free, external sign-up',
      { free: false, signupUrl: 'https://www.teckids.org/campdays' },
      undefined,
      ['Anmelden auf teckids.org', 'https://www.teckids.org/campdays'],
      '/events/teckids-campdays-2026-12-28',
    ],
    [
      'free, external sign-up',
      { free: true, signupUrl: 'https://pretix.eu/msb/repair' },
      'kostenlos ✦',
      ['Anmelden auf pretix.eu', 'https://pretix.eu/msb/repair'],
      '/events/teckids-campdays-2026-12-28',
    ],
  ] as const)('%s', (_case, overrides, note, [label, url], secondaryUrl) => {
    const face = eventToFace(anEvent(overrides as Partial<Event>))
    expect(face.note).toBe(note)
    expect(face.primary).toEqual({ label, url })
    expect(face.secondary?.url).toBe(secondaryUrl)
  })

  it('never promises a free seat for an event that costs something', () => {
    const face = eventToFace(anEvent({ free: false, signupUrl: 'https://teckids.org/x' }))
    expect(JSON.stringify(face)).not.toMatch(/kostenlos|Platz sichern/)
  })

  it('keeps the members-only invitation, whatever the sign-up says', () => {
    const face = eventToFace(anEvent({ membersOnly: true, signupUrl: 'https://teckids.org/x' }))
    expect(face.primary).toEqual({ label: 'Mitglied werden', url: '/mitmachen' })
  })

  it('ignores a sign-up address that is not https', () => {
    const face = eventToFace(anEvent({ signupUrl: 'http://teckids.org/x' }))
    expect(face.primary?.label).toBe('Platz sichern')
  })
})

describe('event page', () => {
  it('shows the external sign-up', () => {
    const html = renderToStaticMarkup(<EventArticle ev={anEvent({ signupUrl: 'https://teckids.org/campdays' })} />)
    expect(html).toContain('href="https://teckids.org/campdays"')
    expect(html).toContain('Anmelden auf teckids.org')
  })

  it('shows nothing extra without one', () => {
    expect(renderToStaticMarkup(<EventArticle ev={anEvent()} />)).not.toContain('Anmelden auf')
  })
})

describe('sign-up address', () => {
  it.each([
    ['', true],
    ['   ', true],
    [null, true],
    ['https://teckids.org/anmeldung', true],
    ['http://teckids.org', false],
    ['teckids.org', false],
    ['javascript:alert(1)', false],
  ])('%j is valid: %s', (value, ok) => {
    expect(validateSignupUrl(value) === true).toBe(ok)
  })

  it('reads the host without www', () => {
    expect(eventSignup(' https://www.teckids.org/a ')).toEqual({
      kind: 'external',
      url: 'https://www.teckids.org/a',
      host: 'teckids.org',
    })
  })
})

// S5.4: an event in the Verein's pretix gets its order form on the event page.
const SHOP = 'https://tickets.makerspacebonn.de'

describe('pretix sign-up', () => {
  it.each([
    [`${SHOP}/msb/kurbeln-26/`, `${SHOP}/msb/kurbeln-26/`],
    [`${SHOP}/msb/kurbeln-26`, `${SHOP}/msb/kurbeln-26/`],
    [`${SHOP}/msb/kurbeln-26/?voucher=X#top`, `${SHOP}/msb/kurbeln-26/`],
    [`${SHOP}/msb/repaircafe/4711/`, `${SHOP}/msb/repaircafe/4711/`],
  ])('%s embeds the event %s', (raw, url) => {
    expect(eventSignup(raw)).toEqual({ kind: 'pretix', url, host: 'tickets.makerspacebonn.de' })
  })

  it.each([
    `${SHOP}/msb/`, // organizer page, no event
    `${SHOP}/msb/kurbeln-26/checkout/start`, // a shop sub-page
    'https://pretix.eu/msb/kurbeln-26/', // someone else's pretix: just a link
    'https://tickets.makerspacebonn.de.evil.example/msb/kurbeln-26/',
  ])('%s stays an external link', (raw) => {
    expect(eventSignup(raw)?.kind).toBe('external')
  })

  it('the hero button stays on the site and jumps to the form', () => {
    const paid = eventToFace(anEvent({ free: false, signupUrl: `${SHOP}/msb/kurbeln-26/` }))
    expect(paid.primary).toEqual({ label: 'Tickets', url: '/events/teckids-campdays-2026-12-28#tickets' })
    expect(paid.secondary?.url).toBe('/events')
    const free = eventToFace(anEvent({ signupUrl: `${SHOP}/msb/kurbeln-26/` }))
    expect(free.primary?.label).toBe('Anmelden')
    expect(free.note).toBe('kostenlos ✦')
  })

  it('the event page offers the form but loads nothing from the shop until asked', () => {
    const html = renderToStaticMarkup(<EventArticle ev={anEvent({ signupUrl: `${SHOP}/msb/kurbeln-26` })} />)
    expect(html).toContain('id="tickets"')
    expect(html).toContain('Anmeldeformular öffnen')
    expect(html).toContain(`href="${SHOP}/msb/kurbeln-26/"`) // works without JavaScript
    expect(html).not.toMatch(/<script|<link|pretix-widget|Anmelden auf/)
    // a jump link above the image, the form after the text
    expect(html.indexOf('href="#tickets"')).toBeLessThan(html.indexOf('id="tickets"'))
  })

  it('a members-only event shows no form', () => {
    const html = renderToStaticMarkup(
      <EventArticle ev={anEvent({ membersOnly: true, signupUrl: `${SHOP}/msb/kurbeln-26/` })} />,
    )
    expect(html).not.toContain('id="tickets"')
  })
})
