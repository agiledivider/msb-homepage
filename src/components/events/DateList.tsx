import Link from 'next/link'
import { CARD_TITLE } from '@/components/ui'
import type { eventsToList } from '@/lib/mappers'
import { CancelledBadge, EventTitle, ReplacementLink } from './Cancelled'
import { MembersOnlyBadge } from './MembersOnlyBadge'

type DateItem = ReturnType<typeof eventsToList>[number]

/**
 * The compact "next dates" list of the workshop (S10.2) and series (S5.32)
 * sidebars: a day tile, then title, weekday and time. `membersFlag` shows the
 * members-only flag on a date (the workshop page mixes both kinds).
 */
export function DateList({ items, membersFlag = false }: { items: DateItem[]; membersFlag?: boolean }) {
  return (
    <ul className="m-0 list-none divide-y divide-line p-0">
      {items.map((e) => (
        <li key={e.link?.url ?? e.title} className="py-2.5 first:pt-0 last:pb-0">
          <Link
            href={e.link?.url ?? '/events'}
            className="group grid grid-cols-[52px_1fr] items-start gap-3 text-ink no-underline"
          >
            <span className="rounded-[6px] border border-line bg-fond py-1 text-center">
              <span className="block font-sans text-[20px] leading-none font-bold text-brand-text">{e.day}</span>
              <span className="block font-mono text-[14px] text-muted">{e.sub?.split(' · ')[0]}</span>
            </span>
            <span>
              {e.cancelled ? <CancelledBadge className="mr-1.5 mb-1" /> : null}
              {membersFlag && e.membersOnly ? <MembersOnlyBadge className="mb-1" /> : null}
              <span className={`block text-[15px] font-bold leading-snug ${CARD_TITLE}`}>
                <EventTitle cancelled={e.cancelled}>{e.title}</EventTitle>
              </span>
              <span className="block text-[14px] text-muted">
                {e.sub?.split(' · ')[1]} · {e.time}
              </span>
            </span>
          </Link>
          {e.replacement ? <ReplacementLink replacement={e.replacement} className="ml-16" /> : null}
        </li>
      ))}
    </ul>
  )
}
