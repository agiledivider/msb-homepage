import type { SerializedEditorState } from '@payloadcms/richtext-lexical/lexical'
import { RichText } from '@payloadcms/richtext-lexical/react'
import Link from 'next/link'
import { richTextConverters } from '@/blocks/richtext'
import { seriesPath } from '@/collections/Series'
import { CancelledNotice } from '@/components/events/Cancelled'
import { MembersOnlyBadge } from '@/components/events/MembersOnlyBadge'
import { PretixOrderForm } from '@/components/events/PretixOrderForm'
import { Media } from '@/components/Media'
import { TitleText } from '@/components/TitleText'
import { BTN_PRIMARY, MONO_LINK, PROSE_LINKS, TEXT_LINK } from '@/components/ui'
import type { Replacement } from '@/lib/cancellation'
import { eventSignup, PRETIX_ANCHOR } from '@/lib/eventSignup'
import { eventTimeText, isPastEvent } from '@/lib/eventTime'
import { postMeta } from '@/lib/postMeta'
import type { Blog, Event, Series } from '@/payload-types'

/**
 * The body of a blog post / event page. Shared by the public detail pages and
 * the signed preview link, so a preview shows exactly what goes live.
 */

export const PROSE = `text-[17px] leading-[1.7] text-ink ${PROSE_LINKS} [&_h2]:mt-8 [&_h2]:mb-2 [&_h2]:font-display [&_h2]:text-[24px] [&_h2]:font-extrabold [&_h3]:mt-6 [&_h3]:mb-1.5 [&_h3]:font-sans [&_h3]:text-[20px] [&_h3]:font-bold [&_ol]:mb-4 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:mb-4 [&_ul]:mb-4 [&_ul]:list-disc [&_ul]:pl-5 [&_li]:mb-1`

const TITLE =
  'm-0 mb-3 font-display text-[clamp(40px,5vw,48px)] font-black leading-[1.02] tracking-[-.02em] break-words hyphens-auto [hyphenate-limit-chars:10_4_4]'

const SUBTITLE = 'm-0 mb-4 font-serif text-[20px] italic leading-[1.4] text-muted max-w-[34em]'

export function BlogArticle({ post }: { post: Blog }) {
  const meta = postMeta(post)
  return (
    <main className="mx-auto max-w-[760px] px-4 py-14 md:px-8">
      <div className="mb-3 font-mono text-[14px] tracking-[.06em] text-brand-text">AUS DER WERKSTATT · BLOG</div>
      <h1 className={TITLE}>
        <TitleText text={post.title} />
      </h1>
      {post.subtitle ? <p className={SUBTITLE}>{post.subtitle}</p> : null}
      {meta ? <div className="mb-8 font-mono text-[14px] text-muted">{meta}</div> : null}
      {post.cover && typeof post.cover === 'object' ? (
        <Media
          resource={post.cover}
          placeholder={post.title}
          className="mb-8 h-[380px] w-full overflow-hidden rounded-[14px]"
          sizes="(max-width:760px) 100vw, 760px"
        />
      ) : null}
      {post.body ? (
        <div className={PROSE}>
          <RichText data={post.body as SerializedEditorState} converters={richTextConverters} />
        </div>
      ) : null}
    </main>
  )
}

// Date only — the time of day comes from the event's timeLabel, not the stored date.
const fmt = (d: string) =>
  new Intl.DateTimeFormat('de-DE', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(new Date(d))

/** The series a date belongs to (S5.32), when its page is live; its text stands in for a date without one (S5.39). */
export type EventSeriesLink = { title: string; slug: string; body?: Series['body'] }

export function EventArticle({
  ev,
  series,
  replacement,
  now = new Date(),
}: {
  ev: Event
  series?: EventSeriesLink
  /** Of a cancelled event, when visitors can open it. */
  replacement?: Replacement
  now?: Date
}) {
  // S5.19: an external sign-up shows on the page too (members-only events invite to membership instead);
  // S5.4: a pretix one shows its order form; S5.34: a cancelled event has neither.
  const signup = ev.membersOnly || ev.cancelled ? undefined : eventSignup(ev.signupUrl)
  // S5.39: a date without its own text shows its series' text.
  const body = ev.body ?? series?.body
  const eyebrow = isPastEvent(ev, now) ? 'VERGANGENER TERMIN · EVENT' : 'NÄCHSTER TERMIN · EVENT'
  return (
    <main className="mx-auto max-w-[760px] px-4 py-14 md:px-8">
      <div className="mb-3 font-mono text-[14px] tracking-[.06em] text-brand-text">
        {ev.cancelled ? 'EVENT' : eyebrow}
      </div>
      {ev.cancelled ? <CancelledNotice ev={ev} replacement={replacement} /> : null}
      <h1 className={TITLE}>
        <TitleText text={ev.title} />
      </h1>
      {ev.subtitle ? <p className={SUBTITLE}>{ev.subtitle}</p> : null}
      <div className={`${series ? 'mb-2' : 'mb-8'} font-mono text-[14px] text-muted`}>
        {fmt(ev.date)} · {eventTimeText(ev.timeLabel)}
        {ev.location ? ` · ${ev.location}` : ''}
      </div>
      {series ? (
        // Wraps, unlike MONO_LINK: a long series name must not overflow a 375 px phone.
        <Link
          href={seriesPath(series.slug)}
          className={`mb-8 inline-flex min-h-11 items-center font-mono text-[14px] ${TEXT_LINK}`}
        >
          Teil der Reihe „{series.title}“: alle Termine →
        </Link>
      ) : null}
      {ev.membersOnly && !ev.cancelled ? (
        <div className="mb-8 grid gap-3 rounded-[10px] border-l-8 border-yellow bg-card px-5 py-4 text-[15px] leading-[1.5] md:grid-cols-[1fr_auto] md:items-center md:gap-6">
          <div className="grid justify-items-start gap-1.5">
            <MembersOnlyBadge className="mb-1" />
            <strong>Dieser Termin ist nur für Mitglieder.</strong>
            <span className="text-muted">
              Noch kein Mitglied? Komm zur{' '}
              <Link href="/events" className={TEXT_LINK}>
                Offenen Tür
              </Link>{' '}
              und lern uns kennen.
            </span>
          </div>
          <Link
            href="/mitmachen"
            className="inline-flex min-h-11 items-center justify-self-start rounded-[8px] bg-yellow px-[18px] font-bold text-tinte no-underline ring-yellow ring-inset transition-colors hover:bg-tinte hover:text-yellow hover:ring-2 md:justify-self-end"
          >
            Mitglied werden
          </Link>
        </div>
      ) : null}
      {signup?.kind === 'pretix' ? (
        // S5.4: the form itself sits after the text; this gets there without scrolling past it.
        <a href={`#${PRETIX_ANCHOR}`} className={`mb-6 ${MONO_LINK}`}>
          Zur Anmeldung ↓
        </a>
      ) : null}
      {signup?.kind === 'external' ? (
        <div className="mb-8 grid gap-3 rounded-[10px] border-l-8 border-brand bg-card px-5 py-4 text-[15px] leading-[1.5] md:grid-cols-[1fr_auto] md:items-center md:gap-6">
          <span>
            Die Anmeldung läuft über <strong>{signup.host}</strong>.
          </span>
          <a
            href={signup.url}
            rel="noopener"
            className={`inline-flex min-h-11 items-center justify-self-start rounded-[8px] px-[18px] font-bold md:justify-self-end ${BTN_PRIMARY}`}
          >
            Anmelden auf {signup.host}
          </a>
        </div>
      ) : null}
      {ev.image && typeof ev.image === 'object' ? (
        <Media
          resource={ev.image}
          placeholder={ev.title}
          className="mb-8 h-[380px] w-full overflow-hidden rounded-[14px]"
          sizes="(max-width:760px) 100vw, 760px"
        />
      ) : null}
      {ev.seriesNote ? (
        <div className="mb-8 rounded-[10px] border-l-8 border-brand bg-card px-5 py-4">
          <div className="mb-1 font-mono text-[14px] tracking-[.06em] text-brand-text">AN DIESEM TERMIN</div>
          <p className="whitespace-pre-line text-[17px] leading-[1.6] text-ink">{ev.seriesNote}</p>
        </div>
      ) : null}
      {ev.description && !body ? <p className="mb-6 text-[17px] leading-[1.7] text-ink">{ev.description}</p> : null}
      {body ? (
        <div className={PROSE}>
          <RichText data={body as SerializedEditorState} converters={richTextConverters} />
        </div>
      ) : null}
      {signup?.kind === 'pretix' ? <PretixOrderForm url={signup.url} host={signup.host} /> : null}
    </main>
  )
}
