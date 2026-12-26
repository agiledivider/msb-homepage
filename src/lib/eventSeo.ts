import type { Event } from '@/payload-types'
import { cancelledTitle } from './cancellation'
import { eventSignup } from './eventSignup'
import { BERLIN_TZ, berlinIso, isPastEvent, resolveEventTimes } from './eventTime'
import { socialImageUrl } from './mappers'
import { postDate } from './postMeta'

/** How an event page shows up in search results, browser tabs and shared links (S5.31). */

const monthName = new Intl.DateTimeFormat('de-DE', { month: 'long', timeZone: BERLIN_TZ })

/** Many old titles end in their date: "… am 17.11.2018", "(25.04 - 26.04.2026)", "23. und 24. November 2024". */
function namesItsDate(title: string, date: string): boolean {
  const [year, month, day] = berlinIso(new Date(date)).slice(0, 10).split('-')
  const months = `0?${Number(month)}\\b|${monthName.format(new Date(date))}`
  // The day, then the month, then the year; between them only what a range of days needs.
  const pattern = `\\b0?${Number(day)}\\b[\\d\\s.&+–-]*(?:und [\\d\\s.]*)?(?:${months})[\\d\\s.&+–-]*?\\b(?:${year}|${year.slice(2)})\\b`
  return new RegExp(pattern, 'i').test(title)
}

/** "Offene Tür am 12. Januar 2027": the dates of a series share their name, so the title tells them apart. */
export function eventPageTitle({ title, date, cancelled }: Pick<Event, 'title' | 'date' | 'cancelled'>): string {
  const day = postDate(date) // null in a draft without a date
  return cancelledTitle(!day || namesItsDate(title, date) ? title : `${title} am ${day}`, cancelled)
}

const OWN_ADDRESS = {
  '@type': 'PostalAddress',
  streetAddress: 'Kennedyallee 18',
  postalCode: '53175',
  addressLocality: 'Bonn',
  addressCountry: 'DE',
}

/** The free-text place; undefined when there is none to go to (Google lists no online-only events). */
function eventPlace(location: string | null | undefined) {
  const text = location?.trim()
  if (!text) return undefined
  if (/Kennedyallee 18\b/i.test(text)) return { '@type': 'Place', name: 'MakerSpace Bonn', address: OWN_ADDRESS }
  if (/online|webinar|virtuell/i.test(text)) return undefined
  // Somewhere else: as the editor wrote it, without guessing which part is the street.
  return { '@type': 'Place', address: { '@type': 'PostalAddress', streetAddress: text } }
}

/** Start and end as Google wants them: a day alone when no time is known, and no end we would have to make up. */
function eventDates({ date, endDate, timeLabel }: Pick<Event, 'date' | 'endDate' | 'timeLabel'>) {
  const times = resolveEventTimes(date, endDate, timeLabel)
  const firstDay = berlinIso(new Date(date)).slice(0, 10)
  const endDay = endDate ? berlinIso(new Date(endDate)).slice(0, 10) : firstDay
  const lastDay = endDay > firstDay ? endDay : undefined
  if (times.allDay) return { startDate: firstDay, endDate: lastDay }
  return { startDate: berlinIso(times.start), endDate: times.endStated ? berlinIso(times.end) : lastDay }
}

/**
 * The event for Google's event search, or undefined when it doesn't belong
 * there: over, for members only (Falk 2026-12-26), or without a place to go to.
 * Fields: https://developers.google.com/search/docs/appearance/structured-data/event (read 2026-12-26).
 *
 * Left out because the CMS doesn't know them for sure: the price ("Kostenlos"
 * is ticked by default, also on old events that cost something) and the
 * organizer (some events are run by guests).
 */
export function eventJsonLd(ev: Event, now: Date, origin: string) {
  const location = eventPlace(ev.location)
  if (!ev.date || !location || ev.membersOnly || isPastEvent(ev, now)) return undefined
  const image = socialImageUrl(ev.image)
  // Like on the page: a cancelled event offers no tickets.
  const signup = ev.cancelled ? undefined : eventSignup(ev.signupUrl)
  return {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: ev.title,
    ...eventDates(ev),
    eventStatus: `https://schema.org/${ev.cancelled ? 'EventCancelled' : 'EventScheduled'}`,
    location,
    description: ev.description?.trim() || undefined,
    image: image && new URL(image, origin).href,
    offers: signup && { '@type': 'Offer', url: signup.url },
  }
}
