/**
 * S10.5, on a throwaway database: search engines hear only of an Offene Tür
 * that takes place, a slow calendar holds no page up, and the preview card
 * exists for published workshops only.
 */
import type { Payload } from 'payload'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearOpeningHoursCache } from '@/lib/openingHours'
import { forgetSlowCalendar, loadOpenDoors } from '@/lib/spaceData'
import { EDITORIAL_SKIP } from '@/plugins/editorial/types'

let payload: Payload
const SKIP = { [EDITORIAL_SKIP]: true }

beforeAll(async () => {
  const { getPayloadClient } = await import('@/lib/getPayload')
  payload = await getPayloadClient()
})

describe('dates of the Offene Tür', () => {
  const NOW = new Date('2027-01-05T10:00:00Z')
  const URL_ = 'https://calendar.example.org/basic.ics'
  // Tuesdays 18:00 to 21:00 in Berlin; two of them in the next 14 days
  const ICS = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'BEGIN:VEVENT',
    'UID:tuer',
    'DTSTART;TZID=Europe/Berlin:20270105T180000',
    'DTEND;TZID=Europe/Berlin:20270105T210000',
    'RRULE:FREQ=WEEKLY;BYDAY=TU',
    'SUMMARY:Offene Tür (für Interessierte, Gäste und Mitglieder)',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n')
  const answering = (body: string) => vi.fn(async () => new Response(body)) as unknown as typeof fetch

  const days = async (fetchFn = answering(ICS), waitMs?: number) =>
    (await loadOpenDoors(URL_, { now: NOW, fetchFn, waitMs })).map((t) => t.start.toISOString().slice(0, 10))

  const anEvent = (data: object) =>
    payload.create({
      collection: 'events',
      context: SKIP,
      data: { title: 'Offene Tür', _status: 'published', reviewStatus: 'approved', ...data } as never,
    })

  beforeEach(async () => {
    clearOpeningHoursCache()
    forgetSlowCalendar()
    await payload.delete({ collection: 'events', where: { id: { exists: true } }, context: SKIP })
  })

  it('come from the calendar', async () => {
    expect(await days()).toEqual(['2027-01-05', '2027-01-12'])
  })

  it('leave out the day on which the CMS cancels it', async () => {
    await anEvent({ slug: 'tuer-12', date: '2027-01-12T12:00:00.000Z', cancelled: true })
    expect(await days()).toEqual(['2027-01-05'])
  })

  it('stay when something else is cancelled, or the cancellation is only a draft', async () => {
    await anEvent({ slug: 'kurs', title: 'Lötkurs', date: '2027-01-12T12:00:00.000Z', cancelled: true })
    await anEvent({ slug: 'tuer-offen', date: '2027-01-05T12:00:00.000Z' })
    await anEvent({ slug: 'tuer-entwurf', date: '2027-01-05T12:00:00.000Z', cancelled: true, _status: 'draft' })
    expect(await days()).toEqual(['2027-01-05', '2027-01-12'])
  })

  it.each([
    ['is down', vi.fn(async () => new Response('', { status: 500 })) as unknown as typeof fetch],
    ['is no calendar', answering('<html></html>')],
  ])('are left out when the feed %s', async (_, fetchFn) => {
    expect(await days(fetchFn)).toEqual([])
  })

  it('do not hold up the page when the calendar is slow, and are there for the next visitor', async () => {
    let answer = (_: Response) => {}
    const slow = vi.fn(() => new Promise<Response>((resolve) => (answer = resolve))) as unknown as typeof fetch
    expect(await days(slow, 20)).toEqual([])
    expect(await days(slow, 60_000)).toEqual([]) // the second visitor doesn't wait at all
    answer(new Response(ICS))
    await vi.waitFor(async () => expect(await days(slow)).toHaveLength(2))
    expect(slow).toHaveBeenCalledTimes(1)
  })
})

describe('preview card', () => {
  const card = async (slug: string) => {
    const { GET } = await import('@/app/(frontend)/werkzeug/[slug]/karte.png/route')
    return GET(new Request(`http://localhost/werkzeug/${slug}/karte.png`), { params: Promise.resolve({ slug }) })
  }
  const aWorkshop = (data: object) =>
    payload.create({
      collection: 'workshops',
      context: SKIP,
      data: { _status: 'published', reviewStatus: 'approved', ...data } as never,
    })

  it('is a picture of 1200 × 630 for a published workshop, with or without a drawing', async () => {
    await aWorkshop({ title: 'Textil & Handarbeit', slug: 'karte-textil', icon: 'schere' })
    await aWorkshop({ title: 'Buch, Papier und Siebdruck für alle', slug: 'karte-papier' })
    for (const slug of ['karte-textil', 'karte-papier']) {
      const res = await card(slug)
      expect(res.headers.get('content-type')).toBe('image/png')
      const png = Buffer.from(await res.arrayBuffer())
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630])
    }
  })

  it('does not exist for a draft or an unknown workshop', async () => {
    await aWorkshop({ title: 'Geheimer Plan', slug: 'karte-entwurf', _status: 'draft' })
    expect((await card('karte-entwurf')).status).toBe(404)
    expect((await card('gibt-es-nicht')).status).toBe(404)
  })
})

describe('name on the card', () => {
  it('gets as large as fits, and smaller for long words and long names', async () => {
    const { nameSize } = await import('@/lib/workshopCard/card')
    const size = (name: string) => nameSize(name, { width: 776, height: 370 })
    expect(size('3D-Druck')).toBe(112)
    expect(size('Metallwerkstatt')).toBeLessThan(size('Textil & Handarbeit'))
    expect(size('CAD & ROBOTIK MIT KINDERN UND FAMILIEN')).toBeLessThan(size('Textil & Handarbeit'))
    expect(size('Donaudampfschifffahrtselektrizitätenhaus')).toBeGreaterThanOrEqual(40)
  })
})
