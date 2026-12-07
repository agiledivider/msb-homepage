import { describe, expect, it } from 'vitest'
import { buildICalendar } from '@/lib/ical'

const feed = (summary: string, description?: string) =>
  buildICalendar({
    domain: 'example.org',
    name: 'Test',
    events: [
      {
        uid: 'e1@example.org',
        stamp: new Date('2026-01-01T00:00:00Z'),
        summary,
        description,
        allDay: false,
        start: new Date('2026-01-02T18:00:00Z'),
        end: new Date('2026-01-02T20:00:00Z'),
      },
    ],
  })

/** Unfold RFC 5545 continuation lines, then split on the real CRLF line ends. */
const lines = (ics: string) => ics.replace(/\r\n /g, '').split('\r\n')

describe('iCal feed escaping', () => {
  it.each([
    ['CRLF', '\r\n'],
    ['LF', '\n'],
    ['lone CR', '\r'],
  ])('a %s in a text value cannot start a new property', (_, br) => {
    const ics = feed(`Workshop${br}ATTACH:https://evil.example/x`, `Text${br}BEGIN:VALARM`)
    const props = lines(ics)
    expect(props.some((l) => l.startsWith('ATTACH:'))).toBe(false)
    expect(props.some((l) => l.startsWith('BEGIN:VALARM'))).toBe(false)
    expect(props).toContain('SUMMARY:Workshop\\nATTACH:https://evil.example/x')
    // no stray CR or LF left inside any line
    expect(props.every((l) => !/[\r\n]/.test(l))).toBe(true)
  })
})
