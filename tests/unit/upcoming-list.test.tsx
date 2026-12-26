/** The start page's event list leads on to all events (S5.37). */
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { UpcomingList } from '@/components/events/UpcomingList'
import type { StartPageEvent } from '@/lib/startPageEvents'

const anEvent = (overrides: Partial<StartPageEvent> = {}): StartPageEvent => ({
  id: 1,
  title: 'Löten lernen',
  href: '/events/loeten-lernen',
  date: '2027-01-05T12:00:00.000Z',
  time: '18–21',
  membersOnly: false,
  ...overrides,
})
const render = (events: StartPageEvent[]) =>
  renderToStaticMarkup(createElement(UpcomingList, { events, nowIso: '2027-01-01T12:00:00.000Z', limit: 5 }))

describe('the start page event list', () => {
  it('ends with a link to all events', () => {
    const html = render([anEvent()])
    const link = html.indexOf('href="/events"')
    expect(link).toBeGreaterThan(html.lastIndexOf('</article>'))
    expect(html.slice(link)).toContain('Alle Events ansehen')
  })

  it('offers the link even when nothing is planned', () => {
    expect(render([])).toContain('href="/events"')
  })
})
