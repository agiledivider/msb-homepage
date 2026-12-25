import Link from 'next/link'
import { Media } from '@/components/Media'
import { CARD_TITLE, eventTagClasses } from '@/components/ui'
import { CancelledBadge, EventTitle, ReplacementLink } from './Cancelled'
import { MembersOnlyBadge } from './MembersOnlyBadge'

/** Members-only row (S5.15, design B): a Mitglieder-Gelb bar in the left margin. */
const MEMBERS_BAR =
  'before:absolute before:top-3.5 before:bottom-3.5 before:-left-3 before:w-1.5 before:rounded-[3px] before:bg-yellow'

import { type EventVM, fmtDay2, fmtMonthShort, fmtWeekdayShort, fmtYear } from './model'

/**
 * Dense date list with a small thumbnail per event. `showYear` adds the year
 * under the date (archive, S5.16); the upcoming list doesn't need it.
 *
 * On phones the date sits under the thumbnail, so the text gets the rest of the
 * width and also carries time and place (Falk, 2026-12-24); from `md` date,
 * thumbnail, text and time are four columns.
 */
export function ListView({ events, showYear = false }: { events: EventVM[]; showYear?: boolean }) {
  return (
    <div className="border-t border-line">
      {events.map((e) => (
        <article
          key={e.id}
          className={`group relative grid grid-cols-[100px_1fr] items-start max-md:grid-rows-[auto_1fr] gap-x-3.5 gap-y-2 border-b border-line py-4 md:grid-cols-[72px_128px_1fr_auto] md:items-center md:gap-5 ${e.membersOnly ? MEMBERS_BAR : ''}`}
        >
          <div className="max-md:col-start-1 max-md:row-start-2 md:text-center">
            <div className="max-md:flex max-md:items-baseline max-md:gap-[5px] max-md:whitespace-nowrap">
              <div className="font-display text-[28px] font-extrabold leading-none text-brand-text md:text-[32px]">
                {fmtDay2(e.date)}
              </div>
              <div className="font-mono text-[14px] text-muted">
                {fmtMonthShort(e.date)}
                <span className="max-md:hidden"> ·</span> {fmtWeekdayShort(e.date)}
              </div>
            </div>
            {showYear ? <div className="font-mono text-[14px] text-muted">{fmtYear(e.date)}</div> : null}
          </div>

          <Media
            resource={e.image}
            placeholder="Foto"
            className="aspect-[4/3] w-full overflow-hidden rounded-[8px] max-md:col-start-1 max-md:row-start-1"
            sizes="128px"
          />

          <div className="min-w-0 max-md:col-start-2 max-md:row-span-2 max-md:row-start-1">
            {e.category || e.membersOnly || e.cancelled ? (
              <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                {e.cancelled ? <CancelledBadge /> : null}
                {e.membersOnly ? <MembersOnlyBadge /> : null}
                {e.category ? (
                  <span
                    className={`inline-block rounded-[5px] px-2 py-[3px] font-mono text-[14px] ${eventTagClasses(e.tagColor)}`}
                  >
                    {e.category}
                  </span>
                ) : null}
              </div>
            ) : null}
            <h3 className="m-0 mb-1 font-sans text-[18px] font-bold md:text-[19px]">
              <Link href={e.href} className={`text-inherit no-underline after:absolute after:inset-0 ${CARD_TITLE}`}>
                <EventTitle cancelled={e.cancelled}>{e.title}</EventTitle>
              </Link>
            </h3>
            {e.subtitle ? (
              <p className="m-0 mb-1 font-serif text-[16px] italic leading-[1.35] text-muted">{e.subtitle}</p>
            ) : null}
            {e.description ? (
              // Phones: the subtitle already says it, so the teaser only stands in for a missing one.
              <p
                className={`m-0 line-clamp-2 text-[14px] leading-[1.5] text-muted ${e.subtitle ? 'max-md:hidden' : ''}`}
              >
                {e.description}
              </p>
            ) : null}
            <p className="m-0 mt-1 font-mono text-[14px] text-ink md:hidden">
              {e.time}
              {/* inline-block: a place that doesn't fit moves to the next line as a whole. */}
              {e.location ? (
                <>
                  {' · '}
                  <span className="inline-block">{e.location}</span>
                </>
              ) : null}
            </p>
            {/* Above the row's own link, which covers everything else. */}
            {e.replacement ? <ReplacementLink replacement={e.replacement} className="relative z-[1]" /> : null}
          </div>

          <span className="hidden font-mono text-[14px] text-muted md:block md:justify-self-end md:text-right">
            {e.time}
            {e.location ? <br /> : null}
            {e.location}
          </span>
        </article>
      ))}
    </div>
  )
}
