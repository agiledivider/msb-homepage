/** S5.34: a cancelled event looks cancelled everywhere and invites nobody; every other event looks as before. */
import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { EventArticle } from '@/components/Article'
import { CalendarView } from '@/components/events/CalendarView'
import { ListView } from '@/components/events/ListView'
import { toEventVM } from '@/components/events/model'
import { TilesView } from '@/components/events/TilesView'
import { SeriesPage } from '@/components/SeriesPage'
import { SearchHitRow } from '@/components/search/SearchHitRow'
import { WorkshopPage } from '@/components/WorkshopPage'
import type { Replacements } from '@/lib/cancellation'
import { buildICalendar } from '@/lib/ical'
import type { SearchHit } from '@/lib/search'
import type { Event, Series, Workshop } from '@/payload-types'

const STAMPS = { updatedAt: '2026-12-26T00:00:00.000Z', createdAt: '2026-12-26T00:00:00.000Z' }
const anEvent = (overrides: Partial<Event> = {}): Event =>
  ({
    id: 7,
    title: 'Offene Tür',
    slug: 'offene-tuer-2027-01-05',
    date: '2027-01-05T12:00:00.000Z',
    timeLabel: '18–21',
    description: 'Komm vorbei.',
    ...STAMPS,
    ...overrides,
  }) as Event
const cancelled = (overrides: Partial<Event> = {}) =>
  anEvent({ cancelled: true, cancelReason: 'Die Heizung ist ausgefallen.', ...overrides })
const later = anEvent({ id: 8, slug: 'offene-tuer-2027-01-12', date: '2027-01-12T12:00:00.000Z' })
const instead = { href: '/events/ersatz', date: '2027-01-14T12:00:00.000Z' }
const replacementsOf = (ev: Event): Replacements => new Map(ev.cancelled ? [[7, instead]] : [])

const html = (element: ReactElement) => renderToStaticMarkup(element)
const text = (markup: string) => markup.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ')
const count = (markup: string, what: string) => markup.split(what).length - 1
const series = { id: 1, title: 'Offene Tür', slug: 'offene-tuer', ...STAMPS } as Series
const workshop = { id: 1, title: 'Holz', slug: 'holz', ...STAMPS } as Workshop

const hit = (overrides: Partial<SearchHit> = {}): SearchHit => ({
  kind: 'event',
  id: 'event-7',
  href: '/events/x',
  title: [{ text: 'Offene Tür', hit: false }],
  snippet: [],
  date: '2027-01-05T12:00:00.000Z',
  past: false,
  cancelled: false,
  author: null,
  image: null,
  icon: null,
  ...overrides,
})

/** Every place that shows an event in a list, with the replacement where there is room for it. */
const places: [string, (ev: Event) => ReactElement, { replacement: boolean }][] = [
  ['list', (ev) => <ListView events={[toEventVM(ev, replacementsOf(ev))]} />, { replacement: true }],
  ['tiles', (ev) => <TilesView events={[toEventVM(ev, replacementsOf(ev))]} />, { replacement: true }],
  [
    'calendar',
    (ev) => (
      <CalendarView
        month={new Date(2027, 0, 1)}
        today={new Date(2027, 0, 1)}
        events={[toEventVM(ev, replacementsOf(ev))]}
        onNavigate={() => {}}
      />
    ),
    { replacement: false },
  ],
  [
    'series page',
    (ev) => <SeriesPage series={series} upcoming={[ev]} past={[]} workshops={[]} replacements={replacementsOf(ev)} />,
    { replacement: true },
  ],
  [
    'past dates of a series',
    (ev) => <SeriesPage series={series} upcoming={[]} past={[ev]} workshops={[]} />,
    { replacement: false },
  ],
  [
    'workshop page',
    (ev) => <WorkshopPage workshop={workshop} others={[]} events={[ev]} posts={[]} replacements={replacementsOf(ev)} />,
    { replacement: true },
  ],
  [
    'search',
    (ev) => <SearchHitRow hit={hit({ cancelled: ev.cancelled === true })} size="full" />,
    { replacement: false },
  ],
]

describe.each(places)('%s', (_place, render, shows) => {
  it('strikes the title through and says "Abgesagt" to screen readers once', () => {
    const out = html(render(cancelled()))
    expect(out).toMatch(/<span class="sr-only">Abgesagt: <\/span><s [^>]*>.*Offene Tür.*<\/s>/)
    const spoken = out.replace(/<span aria-hidden="true".*?<\/svg>Abgesagt<\/span>/g, '').replace(/title="[^"]*"/g, '')
    expect(count(spoken, 'Abgesagt')).toBe(1)
  })

  it(`${shows.replacement ? 'links' : 'does without'} the replacement date`, () => {
    const out = html(render(cancelled()))
    expect(out.includes('href="/events/ersatz"')).toBe(shows.replacement)
    expect(text(out).includes('Ersatztermin: Do., 14. Januar 2027')).toBe(shows.replacement)
  })

  it('leaves an event that takes place alone', () => {
    expect(html(render(anEvent()))).not.toMatch(/Abgesagt|<s[ >]|Ersatztermin/)
  })
})

describe('series and workshop page', () => {
  it('lead to the next date that takes place', () => {
    const upcoming = [cancelled(), later]
    for (const page of [
      <SeriesPage key="s" series={series} upcoming={upcoming} past={[]} workshops={[]} />,
      <WorkshopPage key="w" workshop={workshop} others={[]} events={upcoming} posts={[]} />,
    ])
      expect(text(html(page))).toContain('Nächster Termin: 12. JAN')
  })

  it('name no next date when all are cancelled', () => {
    const page = <SeriesPage series={series} upcoming={[cancelled()]} past={[]} workshops={[]} />
    expect(html(page)).not.toContain('Nächster Termin')
  })
})

describe('event page', () => {
  const SHOP = 'https://tickets.makerspacebonn.de/msb/kurbeln-26/'

  it('says at the top that it is off, why and when instead, and keeps the texts', () => {
    const out = html(<EventArticle ev={cancelled({ seriesNote: 'Heute löten wir.' })} replacement={instead} />)
    const notice = out.indexOf('Dieser Termin findet nicht statt.')
    expect(notice).toBeGreaterThan(0)
    expect(notice).toBeLessThan(out.indexOf('<h1'))
    expect(out).toContain('Die Heizung ist ausgefallen.')
    expect(out).toContain('href="/events/ersatz"')
    expect(out).toContain('Komm vorbei.')
    expect(out).toContain('Heute löten wir.')
    expect(out).not.toContain('NÄCHSTER TERMIN')
  })

  it.each([
    ['ticket shop', { signupUrl: SHOP }],
    ['other site', { signupUrl: 'https://teckids.org/campdays' }],
    ['members only', { membersOnly: true, signupUrl: SHOP }],
  ])('offers no sign-up, tickets or membership: %s', (_what, overrides) => {
    const out = html(<EventArticle ev={cancelled(overrides)} />)
    expect(out).not.toMatch(/tickets|teckids|Anmeld|Mitglied werden/)
  })

  it('still says that it was for members only', () => {
    expect(html(<EventArticle ev={cancelled({ membersOnly: true })} />)).toContain('Nur für Mitglieder')
  })

  it('looks as before once the switch is off, whatever reason and replacement still say', () => {
    const undone = cancelled({ cancelled: false, signupUrl: SHOP })
    expect(html(<EventArticle ev={undone} />)).toBe(html(<EventArticle ev={anEvent({ signupUrl: SHOP })} />))
  })
})

describe('calendar feed', () => {
  const lines = (overrides: { cancelled?: boolean; stamp?: Date } = {}) =>
    buildICalendar({
      domain: 'example.org',
      name: 'Test',
      events: [
        {
          uid: 'e1',
          stamp: new Date('2026-12-26T10:00:00Z'),
          summary: 'X',
          allDay: true,
          startDate: '20270105',
          endDate: '20270106',
          ...overrides,
        },
      ],
    }).split('\r\n')
  const sequence = (stamp: string) =>
    Number(
      lines({ stamp: new Date(stamp) })
        .find((l) => l.startsWith('SEQUENCE:'))
        ?.slice(9),
    )

  it('marks only cancelled events with the status', () => {
    expect(lines({ cancelled: true })).toContain('STATUS:CANCELLED')
    expect(lines().join()).not.toContain('STATUS')
  })

  it('counts up with every change, so cancelling and undoing it both reach subscribers', () => {
    expect(lines()).toContain('LAST-MODIFIED:20261226T100000Z')
    expect(sequence('2026-12-26T10:00:01Z')).toBeGreaterThan(sequence('2026-12-26T10:00:00Z'))
    expect(sequence('2060-01-01T00:00:00Z')).toBeLessThan(2 ** 31)
  })
})
