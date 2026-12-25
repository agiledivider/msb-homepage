import Link from 'next/link'
import { eventTagClasses } from '@/components/ui'
import { CANCELLED_LABEL } from '@/lib/cancellation'
import { CancelledSign, EventTitle } from './Cancelled'
import { MEMBERS_ONLY_LABEL, MembersOnlyBadge } from './MembersOnlyBadge'
import { type EventVM, fmtMonthYear } from './model'

const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']

/**
 * Month grid: one calendar month with its events as chips per day.
 *
 * Month navigation calls back rather than linking to `?month=…` — a static host
 * can't serve a different document per query string, so `EventsClient` owns the
 * month as state and mirrors it into the URL.
 */
export function CalendarView({
  month,
  events,
  today,
  onNavigate,
}: {
  month: Date
  events: EventVM[]
  today: Date
  onNavigate: (month: Date) => void
}) {
  const year = month.getFullYear()
  const mo = month.getMonth()
  const firstWeekday = (new Date(year, mo, 1).getDay() + 6) % 7 // Monday = 0
  const daysInMonth = new Date(year, mo + 1, 0).getDate()

  // Bucket events by day-of-month.
  const byDay = new Map<number, EventVM[]>()
  for (const e of events) {
    const day = e.date.getDate()
    byDay.set(day, [...(byDay.get(day) ?? []), e])
  }

  // Leading blanks + day numbers, padded to full weeks.
  const cells: (number | null)[] = [
    ...Array<null>(firstWeekday).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ]
  while (cells.length % 7 !== 0) cells.push(null)

  const prev = new Date(year, mo - 1, 1)
  const next = new Date(year, mo + 1, 1)
  const isToday = (day: number) => today.getFullYear() === year && today.getMonth() === mo && today.getDate() === day

  const navBtn =
    'rounded-[8px] border border-line px-3 py-1.5 no-underline transition-colors hover:border-brand hover:text-brand-text'

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-3 font-mono text-[14px] text-muted">
        <button type="button" onClick={() => onNavigate(prev)} className={navBtn}>
          ← {fmtMonthYear(prev)}
        </button>
        <h2 className="m-0 font-sans text-[20px] font-bold text-ink md:text-[22px]">{fmtMonthYear(month)}</h2>
        <button type="button" onClick={() => onNavigate(next)} className={navBtn}>
          {fmtMonthYear(next)} →
        </button>
      </div>

      <div className="overflow-x-auto">
        <div className="min-w-[680px]">
          <div className="grid grid-cols-7 gap-px">
            {WEEKDAYS.map((w) => (
              <div key={w} className="bg-card py-2 text-center font-mono text-[14px] tracking-[.06em] text-muted">
                {w}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-px overflow-hidden rounded-[10px] border border-line bg-line">
            {cells.map((day, i) => {
              const dayEvents = day ? (byDay.get(day) ?? []) : []
              return (
                // biome-ignore lint/suspicious/noArrayIndexKey: a grid cell is identified by its position (blank cells have no day)
                <div key={i} className={`min-h-[104px] bg-card p-1.5 ${day ? '' : 'bg-fond'}`}>
                  {day ? (
                    <div
                      className={`mb-1 flex h-6 w-6 items-center justify-center rounded-full font-mono text-[14px] ${
                        isToday(day) ? 'bg-brand font-bold text-tinte' : 'text-muted'
                      }`}
                    >
                      {day}
                    </div>
                  ) : null}
                  <div className="flex flex-col gap-1">
                    {dayEvents.map((e) => (
                      <Link
                        key={e.id}
                        href={e.href}
                        title={[e.time, e.title, e.membersOnly && MEMBERS_ONLY_LABEL, e.cancelled && CANCELLED_LABEL]
                          .filter(Boolean)
                          .join(' · ')}
                        className={`relative block truncate rounded-[4px] px-1.5 py-0.5 text-[14px] leading-tight no-underline decoration-2 underline-offset-2 hover:underline ${e.membersOnly ? 'bg-yellow text-tinte' : eventTagClasses(e.tagColor)}`}
                      >
                        {e.cancelled ? <CancelledSign className="mr-1" /> : null}
                        {e.membersOnly ? <MembersOnlyBadge compact className="mr-1" /> : null}
                        <span className="font-semibold">{e.time}</span>{' '}
                        <EventTitle cancelled={e.cancelled}>{e.title}</EventTitle>
                      </Link>
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
