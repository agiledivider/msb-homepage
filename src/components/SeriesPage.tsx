import type { SerializedEditorState } from '@payloadcms/richtext-lexical/lexical'
import { RichText } from '@payloadcms/richtext-lexical/react'
import Link from 'next/link'
import { richTextConverters } from '@/blocks/richtext'
import { PROSE } from '@/components/Article'
import { CancelledBadge, EventTitle } from '@/components/events/Cancelled'
import { DateList } from '@/components/events/DateList'
import { MembersOnlyBadge } from '@/components/events/MembersOnlyBadge'
import type { Replacements } from '@/lib/cancellation'
import { asMedia, eventsToList } from '@/lib/mappers'
import { rhythmText, scheduleFrom } from '@/lib/seriesSchedule'
import type { Event, Series, Workshop } from '@/payload-types'
import { Polaroid } from './Polaroid'
import { TitleText } from './TitleText'
import { BTN_PRIMARY, BTN_SECONDARY, CARD_TITLE, MONO_LINK, TapeTag } from './ui'

/**
 * One recurring series' page (S5.32): what it is, when it happens, the next
 * dates and the past ones, and the workshops it belongs to. Same parts as the
 * workshop and event pages, no new design.
 */

const H2 = 'm-0 mb-4 font-display text-[24px] font-extrabold md:text-[26px]'
const BOX = 'rounded-[12px] border border-line bg-card p-4'
const BOX_LABEL = 'mb-3 font-mono text-[14px] tracking-[.06em] text-muted'
const BTN = 'inline-flex min-h-11 items-center justify-center rounded-[8px] px-4 text-[14px] font-bold'

const pastDate = (d: string) =>
  new Intl.DateTimeFormat('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Europe/Berlin',
  }).format(new Date(d))

export function SeriesPage({
  series: s,
  upcoming: upcomingEvents,
  past,
  workshops,
  replacements,
}: {
  series: Series
  /** Upcoming dates, soonest first. */
  upcoming: Event[]
  /** Past dates, newest first. */
  past: Event[]
  workshops: Workshop[]
  /** For the cancelled ones among `upcoming`. */
  replacements?: Replacements
}) {
  const image = asMedia(s.image)
  const upcoming = eventsToList(upcomingEvents, replacements)
  const next = upcoming.find((e) => !e.cancelled)
  // S5.38: the free text wins; otherwise the line is written from the rule.
  const rhythm = s.rhythm?.trim() || rhythmText(scheduleFrom(s.schedule), s.timeLabel)
  const facts = [rhythm, s.location].filter(Boolean).join(' · ')

  return (
    <main className="mx-auto max-w-shell px-4 pb-14 md:px-8">
      <div className="animate-msbfade">
        <nav aria-label="Brotkrumen" className="pt-6 font-mono text-[14px] text-muted md:pt-8">
          <Link href="/events" className={MONO_LINK}>
            Termine
          </Link>
          <span aria-hidden> / </span>
          <span aria-current="page">{s.title}</span>
        </nav>

        {/* Head */}
        <div className="grid items-center gap-8 pt-4 md:grid-cols-[1fr_minmax(260px,400px)] md:gap-12">
          <div>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <TapeTag color={s.tagColor === 'orange' ? 'orange' : 'green'}>{s.category || 'REIHE'}</TapeTag>
              {s.membersOnly ? <MembersOnlyBadge /> : null}
            </div>
            <h1 className="m-0 mb-3.5 font-display text-[clamp(36px,6vw,52px)] font-black leading-[1.02] tracking-[-.02em] break-words hyphens-auto [hyphenate-limit-chars:10_4_4]">
              <TitleText text={s.title} />
            </h1>
            {s.description ? (
              <p className="m-0 max-w-[34em] text-[17px] leading-[1.55] md:text-[18px]">{s.description}</p>
            ) : null}
            {facts ? <p className="m-0 mt-3 font-mono text-[14px] text-muted">{facts}</p> : null}
            <div className="mt-5 flex flex-wrap gap-3">
              {next?.link?.url ? (
                <Link href={next.link.url} className={`${BTN} ${BTN_PRIMARY}`}>
                  Nächster Termin: {next.day}. {next.sub?.split(' · ')[0]} →
                </Link>
              ) : null}
              <Link href="/events" className={`${BTN} ${next ? BTN_SECONDARY : BTN_PRIMARY}`}>
                Alle Termine{next ? '' : ' →'}
              </Link>
            </div>
          </div>
          {image ? (
            <div className="mx-auto w-full max-w-[400px]">
              <Polaroid image={image} rotate={2} sizes="(max-width:767px) 100vw, 400px" priority />
            </div>
          ) : null}
        </div>

        <div className="mt-10 grid items-start gap-10 lg:grid-cols-[1fr_300px]">
          <div className="min-w-0">
            {s.body ? (
              <section className={`mb-10 max-w-[760px] ${PROSE}`}>
                <RichText data={s.body as SerializedEditorState} converters={richTextConverters} />
              </section>
            ) : null}

            {past.length ? (
              <section className="mb-10">
                <h2 className={H2}>Vergangene Termine</h2>
                <ul className="m-0 list-none divide-y divide-line rounded-[12px] border border-line bg-card p-0">
                  {past.map((e) => (
                    <li key={e.id}>
                      <Link
                        href={`/events/${e.slug}`}
                        className="group grid grid-cols-[96px_1fr] items-baseline gap-3 px-4 py-2.5 text-ink no-underline"
                      >
                        <span className="font-mono text-[14px] text-muted">{pastDate(e.date)}</span>
                        <span className={`text-[15px] leading-snug ${CARD_TITLE}`}>
                          {e.cancelled ? <CancelledBadge className="mr-2" /> : null}
                          <EventTitle cancelled={e.cancelled === true}>{e.title}</EventTitle>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </div>

          {/* Phones: next dates before the long list of past ones. */}
          <aside className="flex flex-col gap-4 max-lg:order-first lg:sticky lg:top-24">
            <div className={BOX}>
              <div className={BOX_LABEL}>NÄCHSTE TERMINE</div>
              {upcoming.length ? (
                <DateList items={upcoming} />
              ) : (
                <p className="m-0 text-[15px] leading-[1.5]">
                  Gerade ist kein Termin geplant. Schau bald wieder vorbei oder komm zur <b>Offenen Tür</b>: für alle
                  und kostenlos.
                </p>
              )}
              <Link href="/events" className={`mt-2 ${MONO_LINK}`}>
                alle Termine →
              </Link>
            </div>

            {workshops.length ? (
              <div className={BOX}>
                <div className={BOX_LABEL}>FINDET STATT IN</div>
                <ul className="m-0 flex list-none flex-col gap-1 p-0">
                  {workshops.map((w) => (
                    <li key={w.id}>
                      <Link href={`/werkzeug/${w.slug}`} className={MONO_LINK}>
                        {w.title} →
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </aside>
        </div>
      </div>
    </main>
  )
}
