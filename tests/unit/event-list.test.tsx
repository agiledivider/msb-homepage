/** The event list shows when and where, on phones too (time and place were missing there until 2026-12-24). */
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ListView } from '@/components/events/ListView'
import type { EventVM } from '@/components/events/model'

const anEvent = (overrides: Partial<EventVM> = {}): EventVM => ({
  id: 1,
  title: 'Offene Tür',
  href: '/events/offene-tuer',
  date: new Date('2027-01-05T12:00:00Z'),
  time: '18–21',
  location: 'Kennedyallee 18',
  membersOnly: false,
  ...overrides,
})
/** The text of the line only phones show. */
const phoneLine = (event: EventVM) =>
  /<p class="[^"]*md:hidden[^"]*">(.*?)<\/p>/
    .exec(renderToStaticMarkup(createElement(ListView, { events: [event] })))?.[1]
    ?.replace(/<[^>]*>/g, '')

describe('event list on phones', () => {
  it('names time and place', () => {
    expect(phoneLine(anEvent())).toBe('18–21 · Kennedyallee 18')
  })

  it('shows only the time without a place', () => {
    expect(phoneLine(anEvent({ location: null }))).toBe('18–21')
  })
})
