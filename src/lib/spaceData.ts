import { berlinDay, startOfTodayBerlin } from './eventTime'
import { getPayloadClient } from './getPayload'
import { isOpenDoor, loadOpenDoorTimes, type OpenTime, WINDOW_DAYS } from './openingHours'
import { findPublic } from './publicData'
import { siteUrl } from './seo'
import { spaceJsonLd } from './space'

/** A page doesn't wait longer for the calendar. The answer still fills the cache for the next visitor. */
const CALENDAR_WAIT_MS = 1000

/** After one visitor waited in vain, nobody waits until the calendar has answered again. */
let calendarAnswers = true

/** Test hook. */
export function forgetSlowCalendar() {
  calendarAnswers = true
}

type Deps = { now: Date; fetchFn?: typeof fetch; waitMs?: number }

function within<T>(work: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout>
  const timeUp = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), ms)
  })
  return Promise.race([work, timeUp]).finally(() => clearTimeout(timer))
}

/** Berlin days on which the CMS says that the Offene Tür is off, whatever the calendar still shows. */
async function daysCalledOff(now: Date): Promise<Set<string>> {
  const from = startOfTodayBerlin(now)
  const until = new Date(from.getTime() + (WINDOW_DAYS + 1) * 24 * 60 * 60 * 1000)
  const { docs } = await findPublic({
    collection: 'events',
    where: {
      and: [
        { cancelled: { equals: true } },
        { date: { greater_than_equal: from.toISOString() } },
        { date: { less_than: until.toISOString() } },
      ],
    },
    limit: 100,
    depth: 0,
    select: { title: true, date: true },
  })
  return new Set(docs.filter((e) => isOpenDoor(e.title)).map((e) => berlinDay(new Date(e.date))))
}

/** The dates we can promise; none when the calendar or the CMS can't be asked. */
export async function loadOpenDoors(
  icsUrl: string | null | undefined,
  { now, fetchFn, waitMs = CALENDAR_WAIT_MS }: Deps,
): Promise<OpenTime[]> {
  try {
    const times = await within(loadOpenDoorTimes(icsUrl, { now, fetchFn }), calendarAnswers ? waitMs : 0)
    calendarAnswers = times !== null
    if (!times?.length) return []
    const off = await daysCalledOff(now)
    return times.filter((t) => !off.has(berlinDay(t.start)))
  } catch {
    return []
  }
}

/** The space for search engines, with what the Website-Einstellungen and the calendar know right now. */
export async function loadSpaceJsonLd(now: Date) {
  const payload = await getPayloadClient()
  const site = await payload.findGlobal({ slug: 'siteSettings', depth: 0 }).catch(() => null)
  const openDoors = await loadOpenDoors(site?.openingHours?.icsUrl, { now })
  return spaceJsonLd({ phone: site?.footer?.phone, openDoors, origin: siteUrl() })
}
