import { faBan } from '@fortawesome/free-solid-svg-icons'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { TEXT_LINK } from '@/components/ui'
import { CANCELLED_LABEL, type Replacement, replacementText } from '@/lib/cancellation'
import type { Event } from '@/payload-types'
import { MembersOnlyBadge } from './MembersOnlyBadge'

/**
 * How a cancelled event looks (S5.34, Falk 2026-12-26): a badge in
 * Sicherheitsrot and the title struck through. Screen readers hear "Abgesagt"
 * once, as part of the title, so it is also in the name of a link.
 */
export function CancelledBadge({ className = '' }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-[5px] bg-red px-2 py-[3px] font-sans text-[14px] font-bold leading-[1.3] text-white ${className}`}
    >
      <FontAwesomeIcon icon={faBan} className="h-[0.85em] w-[0.85em]" />
      {CANCELLED_LABEL}
    </span>
  )
}

/** The badge's sign alone, for calendar cells too narrow for the title. */
export function CancelledSign({ className = '' }: { className?: string }) {
  return (
    <span aria-hidden className={`inline-flex rounded-[3px] bg-red p-[2px] align-[-2px] text-white ${className}`}>
      <FontAwesomeIcon icon={faBan} className="h-[0.8em] w-[0.8em]" />
    </span>
  )
}

/** An event's title in lists, struck through when the event is cancelled. */
export function EventTitle({ cancelled, children }: { cancelled?: boolean; children: ReactNode }) {
  if (!cancelled) return children
  return (
    <>
      <span className="sr-only">{CANCELLED_LABEL}: </span>
      <s className="decoration-2">{children}</s>
    </>
  )
}

export function ReplacementLink({ replacement, className = '' }: { replacement: Replacement; className?: string }) {
  return (
    <Link
      href={replacement.href}
      className={`inline-flex min-h-11 items-center font-mono text-[14px] ${TEXT_LINK} ${className}`}
    >
      {replacementText(replacement)}
      {'\u00a0'}→
    </Link>
  )
}

/** The box at the top of a cancelled event's page; takes the place of sign-up and membership invitation. */
export function CancelledNotice({ ev, replacement }: { ev: Event; replacement?: Replacement }) {
  return (
    <div className="mb-6 grid justify-items-start gap-1.5 rounded-[10px] border-l-8 border-red bg-card px-5 py-4 text-[17px] leading-[1.5]">
      <div className="mb-1 flex flex-wrap items-center gap-1.5">
        <CancelledBadge />
        {ev.membersOnly ? <MembersOnlyBadge /> : null}
      </div>
      <strong>Dieser Termin findet nicht statt.</strong>
      {ev.cancelReason ? <span>{ev.cancelReason}</span> : null}
      {replacement ? <ReplacementLink replacement={replacement} /> : null}
    </div>
  )
}
