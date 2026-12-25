import type { Where } from 'payload'
import { BERLIN_TZ } from './eventTime'

/** Cancelled events (S5.34): the wording and rules shared by the site, the calendar feed and the CMS. */
export const CANCELLED_LABEL = 'Abgesagt'

/** For titles without room for the badge: calendar apps, browser tabs, shared links. */
export const cancelledTitle = (title: string, cancelled?: boolean | null) =>
  cancelled ? `${CANCELLED_LABEL}: ${title}` : title

/** Not cancelled; events from before the switch count as taking place. */
export const TAKES_PLACE: Where = {
  or: [{ cancelled: { equals: false } }, { cancelled: { exists: false } }],
}

/** Where and when a cancelled event takes place instead. */
export type Replacement = { href: string; date: string }

/** By the id of the cancelled event; only replacements visitors can open (see cancelledEvents.ts). */
export type Replacements = ReadonlyMap<number, Replacement>

const dateFmt = new Intl.DateTimeFormat('de-DE', {
  weekday: 'short',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: BERLIN_TZ,
})

/** "Ersatztermin: Di., 12. Januar 2027" */
export const replacementText = ({ date }: Replacement) => `Ersatztermin: ${dateFmt.format(new Date(date))}`
