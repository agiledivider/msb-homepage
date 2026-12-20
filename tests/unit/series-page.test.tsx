/**
 * A series page (S5.32) and the link from a date to its series: what it is,
 * the next dates (or that none is planned), the past dates and its workshops.
 */
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { EventArticle } from '@/components/Article'
import { SeriesPage } from '@/components/SeriesPage'
import type { Event, Series, Workshop } from '@/payload-types'

const STAMPS = { updatedAt: '2026-12-19T00:00:00.000Z', createdAt: '2026-12-19T00:00:00.000Z' }

const aSeries = (overrides: Partial<Series> = {}): Series =>
  ({
    id: 1,
    title: 'Offene Tür',
    slug: 'offene-tuer',
    rhythm: 'jeden Dienstag, 18–21 Uhr',
    location: 'Kennedyallee 18',
    description: 'Komm vorbei und schau dich um.',
    ...STAMPS,
    ...overrides,
  }) as Series

const anEvent = (overrides: Partial<Event> = {}): Event =>
  ({
    id: 7,
    title: 'Offene Tür',
    slug: 'offene-tuer-2027-01-05',
    date: '2027-01-05T12:00:00.000Z',
    timeLabel: '18–21',
    ...STAMPS,
    ...overrides,
  }) as Event

const aWorkshop = (overrides: Partial<Workshop> = {}): Workshop =>
  ({ id: 3, title: 'Textilwerkstatt', slug: 'textil', ...STAMPS, ...overrides }) as Workshop

const page = (props: { upcoming?: Event[]; past?: Event[]; workshops?: Workshop[]; series?: Series }) =>
  renderToStaticMarkup(
    createElement(SeriesPage, {
      series: props.series ?? aSeries(),
      upcoming: props.upcoming ?? [],
      past: props.past ?? [],
      workshops: props.workshops ?? [],
    }),
  )

describe('series page', () => {
  it('says what the series is, when and where', () => {
    const html = page({})
    expect(html).toContain('<h1')
    expect(html).toContain('Offene Tür')
    expect(html).toContain('Komm vorbei und schau dich um.')
    expect(html).toContain('jeden Dienstag, 18–21 Uhr · Kennedyallee 18')
  })

  it('leads to the next date and lists the upcoming ones', () => {
    const html = page({
      upcoming: [anEvent(), anEvent({ id: 8, slug: 'offene-tuer-2027-01-12', date: '2027-01-12T12:00:00.000Z' })],
    })
    expect(html).toContain('Nächster Termin: 05.')
    expect(html).toContain('href="/events/offene-tuer-2027-01-05"')
    expect(html).toContain('href="/events/offene-tuer-2027-01-12"')
    expect(html).not.toContain('Gerade ist kein Termin geplant')
  })

  it('still makes sense without upcoming dates', () => {
    const html = page({})
    expect(html).toContain('Gerade ist kein Termin geplant')
    expect(html).not.toContain('Nächster Termin')
  })

  it('lists past dates with their date, newest first as given', () => {
    const html = page({
      past: [
        anEvent({ id: 5, slug: 'offene-tuer-2026-12-15', date: '2026-12-15T12:00:00.000Z' }),
        anEvent({ id: 4, slug: 'offene-tuer-2026-12-08', date: '2026-12-08T12:00:00.000Z' }),
      ],
    })
    expect(html).toContain('Vergangene Termine')
    expect(html.indexOf('15.12.2026')).toBeLessThan(html.indexOf('08.12.2026'))
    expect(html).toContain('href="/events/offene-tuer-2026-12-08"')
  })

  it('hides the past section when there is none', () => {
    expect(page({})).not.toContain('Vergangene Termine')
  })

  it('links its workshops', () => {
    const html = page({ workshops: [aWorkshop()] })
    expect(html).toContain('FINDET STATT IN')
    expect(html).toContain('href="/werkzeug/textil"')
    expect(page({})).not.toContain('FINDET STATT IN')
  })

  it('shows the members-only flag for a members-only series', () => {
    expect(page({ series: aSeries({ membersOnly: true }) })).toContain('Nur für Mitglieder')
    expect(page({})).not.toContain('Nur für Mitglieder')
  })
})

describe('event page link to its series', () => {
  it('links the series when it is live', () => {
    const html = renderToStaticMarkup(
      createElement(EventArticle, { ev: anEvent(), series: { title: 'Offene Tür', slug: 'offene-tuer' } }),
    )
    expect(html).toContain('href="/events/reihe/offene-tuer"')
    expect(html).toContain('Teil der Reihe „Offene Tür“')
  })

  it('shows no link for a one-off event', () => {
    expect(renderToStaticMarkup(createElement(EventArticle, { ev: anEvent() }))).not.toContain('Teil der Reihe')
  })
})

describe('a date of a series (S5.39)', () => {
  const seriesText = {
    root: {
      type: 'root',
      children: [
        { type: 'paragraph', version: 1, children: [{ type: 'text', text: 'Der Text der Reihe.', version: 1 }] },
      ],
      direction: null,
      format: '',
      indent: 0,
      version: 1,
    },
  } as unknown as Series['body']
  const link = { title: 'Offene Tür', slug: 'offene-tuer', body: seriesText }
  const html = (ev: Event) => renderToStaticMarkup(createElement(EventArticle, { ev, series: link }))

  it('shows its note in a box and the series text below', () => {
    const out = html(anEvent({ seriesNote: 'Heute: Weihnachtsdeko löten' }))
    expect(out).toContain('AN DIESEM TERMIN')
    expect(out).toContain('Heute: Weihnachtsdeko löten')
    expect(out.indexOf('Weihnachtsdeko')).toBeLessThan(out.indexOf('Der Text der Reihe.'))
  })

  it('shows its own text instead of the series text', () => {
    const own = JSON.parse(JSON.stringify(seriesText).replace('Der Text der Reihe.', 'Ein eigener Text.'))
    const out = html(anEvent({ body: own }))
    expect(out).toContain('Ein eigener Text.')
    expect(out).not.toContain('Der Text der Reihe.')
    expect(out).not.toContain('AN DIESEM TERMIN')
  })
})
