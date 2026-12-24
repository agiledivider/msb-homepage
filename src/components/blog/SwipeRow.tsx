'use client'

import type { FocusEvent, ReactNode } from 'react'

/**
 * A sideways-scrolling list row. Browsers leave a half-visible item where it is
 * when its link gets keyboard focus, so bring the whole item into view.
 */
export function SwipeRow({ className, children }: { className: string; children: ReactNode }) {
  const showFocused = (event: FocusEvent<HTMLElement>) => {
    if (!event.target.matches(':focus-visible')) return
    event.target.closest('li')?.scrollIntoView({ block: 'nearest', inline: 'start' })
  }
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: only listens to focus bubbling up from the links inside
    <div onFocus={showFocused} className={className}>
      {children}
    </div>
  )
}
