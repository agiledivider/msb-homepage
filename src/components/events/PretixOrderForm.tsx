'use client'

import { createElement, useEffect, useState } from 'react'
import { BTN_PRIMARY, TEXT_LINK } from '@/components/ui'
import { PRETIX_ANCHOR } from '@/lib/eventSignup'
import { PRETIX_ORIGIN } from '@/lib/pretixOrigin.mjs'

/**
 * S5.4: the pretix order form of an event, embedded on its page. Nothing is
 * loaded from the ticket shop until the visitor asks for the form, so a plain
 * page view sends nothing to pretix. Without JavaScript the shop link works.
 */
export function PretixOrderForm({ url, host }: { url: string; host: string }) {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (open) loadPretixWidget(url)
  }, [open, url])

  return (
    <section id={PRETIX_ANCHOR} className="mt-10 scroll-mt-24 rounded-[10px] border-l-8 border-brand bg-card px-5 py-4">
      <h2 className="m-0 mb-1 font-sans text-[18px] font-bold">Anmeldung &amp; Tickets</h2>
      {open ? (
        // The widget brings its own light styles; a white sheet keeps it readable in dark mode.
        <div className="mt-3 rounded-[8px] bg-white p-3 text-tinte">
          {createElement('pretix-widget', { event: url })}
        </div>
      ) : (
        <div className="grid gap-3 text-[15px] leading-[1.5] md:grid-cols-[1fr_auto] md:items-center md:gap-6">
          <p className="m-0">
            Du meldest dich direkt hier an, über unseren Ticketshop auf <strong>{host}</strong>. Das Formular wird erst
            geladen, wenn du es öffnest.
          </p>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className={`inline-flex min-h-11 cursor-pointer items-center justify-self-start rounded-[8px] border-0 px-[18px] font-bold md:justify-self-end ${BTN_PRIMARY}`}
          >
            Anmeldeformular öffnen
          </button>
        </div>
      )}
      <p className="m-0 mt-3 text-[14px] text-muted">
        Oder{' '}
        <a href={url} rel="noopener" className={TEXT_LINK}>
          im Ticketshop öffnen
        </a>
        .
      </p>
    </section>
  )
}

/** Adds the event's widget stylesheet and the (shared) widget script, once each. */
function loadPretixWidget(eventUrl: string) {
  const css = `${eventUrl}widget/v1.css`
  if (!document.querySelector(`link[href="${css}"]`)) {
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.href = css
    document.head.append(link)
  }
  const js = `${PRETIX_ORIGIN}/widget/v1.de.js`
  if (!document.querySelector(`script[src="${js}"]`)) {
    const script = document.createElement('script')
    script.src = js
    script.async = true
    document.head.append(script)
  } else {
    // Script already there (client-side navigation to another event): build the new element.
    ;(window as { PretixWidget?: { buildWidgets?: () => void } }).PretixWidget?.buildWidgets?.()
  }
}
