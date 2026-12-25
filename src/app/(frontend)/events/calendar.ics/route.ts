import { CANCELLED_LABEL, cancelledTitle, type Replacement, replacementText } from '@/lib/cancellation'
import { loadReplacements } from '@/lib/cancelledEvents'
import { resolveEventTimes } from '@/lib/eventTime'
import { buildICalendar, type ICalEvent } from '@/lib/ical'
import { MEMBERS_ONLY_LABEL } from '@/lib/membersOnly'
import { serverURL } from '@/lib/preview'
import { findPublic } from '@/lib/publicData'
import type { Event } from '@/payload-types'

export const dynamic = 'force-dynamic'

/** How far back published events stay in the feed (keeps recent history). */
const HISTORY_MS = 90 * 24 * 60 * 60 * 1000

/** Why it is off and when it takes place instead, above the event's own text. */
function description(e: Event, replacement?: Replacement) {
  if (!e.cancelled) return e.description
  return [
    [CANCELLED_LABEL, e.cancelReason].filter(Boolean).join(': '),
    replacement && `${replacementText(replacement)}, ${serverURL}${replacement.href}`,
    e.description && `\n${e.description}`,
  ]
    .filter(Boolean)
    .join('\n')
}

/**
 * Public iCal subscription feed of published events at /events/calendar.ics.
 * Subscribe once and the client re-polls periodically for new/changed events.
 */
export async function GET() {
  const host = new URL(serverURL).host

  const since = new Date(Date.now() - HISTORY_MS)
  const res = await findPublic({
    collection: 'events',
    where: { date: { greater_than_equal: since.toISOString() } },
    sort: 'date',
    limit: 1000,
    depth: 0,
  })

  const replacements = await loadReplacements(res.docs)

  const events: ICalEvent[] = res.docs.map((e) => {
    const path = `/events/${e.slug ?? e.id}`
    // Date comes from date/endDate; time-of-day is derived from the timeLabel.
    const times = resolveEventTimes(e.date, e.endDate, e.timeLabel)
    return {
      uid: `event-${e.id}@${host}`,
      stamp: new Date(e.updatedAt ?? e.date),
      // S5.15: calendar apps show only the title, so the marker goes into it; S5.34: so does
      // "Abgesagt", because many of them ignore the status.
      cancelled: e.cancelled === true,
      summary: cancelledTitle(e.membersOnly ? `${e.title} (${MEMBERS_ONLY_LABEL})` : e.title, e.cancelled),
      description: description(e, replacements.get(e.id)),
      location: e.location,
      url: `${serverURL}${path}`,
      categories: e.category,
      ...times,
    }
  })

  const body = buildICalendar({
    domain: host,
    name: 'MakerSpace Bonn — Events',
    events,
  })

  return new Response(body, {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'inline; filename="makerspace-bonn.ics"',
      'Cache-Control': 'public, max-age=3600',
    },
  })
}
