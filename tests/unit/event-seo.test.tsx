/** S5.31: search engines and browser tabs know an event page as this event on this day. */
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { EventArticle } from '@/components/Article'
import { JsonLd } from '@/components/JsonLd'
import { eventJsonLd, eventPageTitle } from '@/lib/eventSeo'
import type { Event } from '@/payload-types'

const NOW = new Date('2027-01-05T10:00:00.000Z')
const SITE = 'https://example.org'

const anEvent = (overrides: Partial<Event> = {}): Event =>
  ({
    id: 7,
    title: 'Offene Tür',
    slug: 'offene-tuer-2027-01-12',
    date: '2027-01-12T12:00:00.000Z',
    timeLabel: '18–21:30',
    location: 'Kennedyallee 18',
    description: 'Komm vorbei.',
    updatedAt: '2026-12-26T00:00:00.000Z',
    createdAt: '2026-12-26T00:00:00.000Z',
    ...overrides,
  }) as Event

const dataOf = (overrides: Partial<Event> = {}, now = NOW) => eventJsonLd(anEvent(overrides), now, SITE)

describe('page title', () => {
  const title = (overrides: Partial<Event>) => eventPageTitle(anEvent(overrides))

  it('carries the date, so two dates of a series differ', () => {
    expect(title({})).toBe('Offene Tür am 12. Januar 2027')
    expect(title({ date: '2027-01-19T12:00:00.000Z' })).toBe('Offene Tür am 19. Januar 2027')
  })

  it('says first that a cancelled event is off', () => {
    expect(title({ cancelled: true })).toBe('Abgesagt: Offene Tür am 12. Januar 2027')
  })

  it('names the Berlin day', () => {
    expect(title({ date: '2027-01-11T23:30:00.000Z' })).toBe('Offene Tür am 12. Januar 2027')
  })

  it.each([
    ['Bastelsamstag am 17.11.2018', '2018-11-17'],
    ['Vortrag Robotersumo am 26.09.18', '2018-09-26'],
    ['Gemeinsam Online Osterbasteln Samstag 27.3.2021 11:15 - 13:15', '2021-03-27'],
    ['Online Repair Cafe am 15.April 2021 - SEI DABEI!!!!', '2021-04-15'],
    ['Teckids Campdays im Makerspace (25.04 - 26.04.2026)', '2026-04-25'],
    ['Workshop Demystifizierung Elektronik am 20.-21.01.2024', '2024-01-20'],
    ['Makerwochenende 23. und 24. November 2024', '2024-11-23'],
  ])('does not repeat the date of "%s"', (name, day) => {
    expect(title({ title: name, date: `${day}T12:00:00.000Z` })).toBe(name)
  })

  it.each([
    ['no year', 'Workshop Sinnlos-Maschinen (20.09)', '2018-09-20', '20. September 2018'],
    ['another day', 'Nachtreffen zum 11.01.2027', '2027-01-12', '12. Januar 2027'],
    ['other numbers', 'Code Week 2027, Teil 12', '2027-01-12', '12. Januar 2027'],
  ])('adds the date when the title has %s', (_what, name, day, date) => {
    expect(title({ title: name, date: `${day}T12:00:00.000Z` })).toBe(`${name} am ${date}`)
  })

  it('does without in a draft that has no date yet', () => {
    expect(title({ date: undefined })).toBe('Offene Tür')
  })
})

describe('line above the heading', () => {
  const eyebrow = (overrides: Partial<Event>, now: string) => {
    const html = renderToStaticMarkup(<EventArticle ev={anEvent(overrides)} now={new Date(now)} />)
    return html.match(/>([^<]*EVENT)</)?.[1]
  }

  it.each([
    ['before', {}, '2027-01-05T10:00:00Z', 'NÄCHSTER TERMIN · EVENT'],
    ['in the last minute of its day', {}, '2027-01-12T22:59:00Z', 'NÄCHSTER TERMIN · EVENT'],
    ['from midnight in Berlin', {}, '2027-01-12T23:00:00Z', 'VERGANGENER TERMIN · EVENT'],
    [
      'on the last of several days',
      { endDate: '2027-01-14T12:00:00.000Z' },
      '2027-01-14T20:00:00Z',
      'NÄCHSTER TERMIN · EVENT',
    ],
    [
      'after several days',
      { endDate: '2027-01-14T12:00:00.000Z' },
      '2027-01-14T23:00:00Z',
      'VERGANGENER TERMIN · EVENT',
    ],
    ['when cancelled and over', { cancelled: true }, '2027-02-01T10:00:00Z', 'EVENT'],
  ])('%s', (_when, overrides, now, text) => {
    expect(eyebrow(overrides, now)).toBe(text)
  })
})

describe('data for search engines', () => {
  it('says what, when and where', () => {
    expect(JSON.parse(JSON.stringify(dataOf()))).toEqual({
      '@context': 'https://schema.org',
      '@type': 'Event',
      name: 'Offene Tür',
      startDate: '2027-01-12T18:00:00+01:00',
      endDate: '2027-01-12T21:30:00+01:00',
      eventStatus: 'https://schema.org/EventScheduled',
      location: {
        '@type': 'Place',
        name: 'MakerSpace Bonn',
        address: {
          '@type': 'PostalAddress',
          streetAddress: 'Kennedyallee 18',
          postalCode: '53175',
          addressLocality: 'Bonn',
          addressCountry: 'DE',
        },
      },
      description: 'Komm vorbei.',
    })
  })

  const twoDays = { date: '2027-03-27T12:00:00.000Z', endDate: '2027-03-28T12:00:00.000Z' }
  it.each([
    ['only a start', { timeLabel: 'ab 10' }, '2027-01-12T10:00:00+01:00', undefined],
    ['no time', { timeLabel: null }, '2027-01-12', undefined],
    ['a range past midnight', { timeLabel: '22–2' }, '2027-01-12T22:00:00+01:00', undefined],
    [
      'a day saved as Berlin midnight',
      { date: '2027-01-11T23:00:00.000Z' },
      '2027-01-12T18:00:00+01:00',
      '2027-01-12T21:30:00+01:00',
    ],
    ['days without a time', { ...twoDays, timeLabel: 'Sa–So' }, '2027-03-27', '2027-03-28'],
    ['days with only a start', { ...twoDays, timeLabel: 'ab 19' }, '2027-03-27T19:00:00+01:00', '2027-03-28'],
    [
      'days across the clock change',
      { ...twoDays, timeLabel: '10–14' },
      '2027-03-27T10:00:00+01:00',
      '2027-03-28T14:00:00+02:00',
    ],
  ])('gives the times that are known: %s', (_what, overrides, startDate, endDate) => {
    const data = dataOf(overrides)
    expect([data?.startDate, data?.endDate]).toEqual([startDate, endDate])
  })

  it('links the tickets, but states no price', () => {
    const signupUrl = 'https://tickets.makerspacebonn.de/msb/kurbeln-26/'
    expect(dataOf({ signupUrl, free: true })?.offers).toEqual({ '@type': 'Offer', url: signupUrl })
    expect(dataOf({ free: true })?.offers).toBeUndefined()
  })

  it('marks a cancelled event and sells no tickets for it', () => {
    const data = dataOf({ cancelled: true, signupUrl: 'https://tickets.makerspacebonn.de/msb/kurbeln-26/' })
    expect(data?.eventStatus).toBe('https://schema.org/EventCancelled')
    expect(data?.name).toBe('Offene Tür')
    expect(data?.startDate).toBe('2027-01-12T18:00:00+01:00')
    expect(data?.offers).toBeUndefined()
  })

  it('gives the image its full address', () => {
    const image = { id: 1, url: '/api/media/file/tuer.webp' } as Event['image']
    expect(dataOf({ image })?.image).toBe('https://example.org/api/media/file/tuer.webp')
  })

  it('takes another place as it is written', () => {
    const location = 'Kulturzentrum altes Rathaus, Königswintererstaße 720, 53227 Bonn'
    expect(dataOf({ location })?.location).toEqual({
      '@type': 'Place',
      address: { '@type': 'PostalAddress', streetAddress: location },
    })
  })

  it('knows our own address inside a longer text', () => {
    expect(dataOf({ location: 'MakerSpace Innenhof · Kennedyallee 18' })?.location.name).toBe('MakerSpace Bonn')
  })

  it.each([
    ['members only', { membersOnly: true }, NOW],
    ['online', { location: 'Online (Google Meet)' }, NOW],
    ['no place', { location: null }, NOW],
    ['a draft without a date', { date: undefined }, NOW],
    ['over', {}, new Date('2027-01-12T23:00:00.000Z')],
  ])('there is none: %s', (_what, overrides, now) => {
    expect(dataOf(overrides, now)).toBeUndefined()
  })

  it('is still there on the evening of the event', () => {
    expect(dataOf({}, new Date('2027-01-12T22:59:00.000Z'))).toBeDefined()
  })

  it('cannot be left by a text from the CMS', () => {
    const description = '</script><script>alert(1)</script>'
    const html = renderToStaticMarkup(<JsonLd data={dataOf({ description })} />)
    expect(html.match(/<\/?script/g)).toHaveLength(2)
    expect(JSON.parse(html.replace(/<[^>]*>/g, '')).description).toBe(description)
  })

  it('leaves no empty tag behind', () => {
    expect(renderToStaticMarkup(<JsonLd data={undefined} />)).toBe('')
  })
})
