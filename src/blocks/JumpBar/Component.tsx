'use client'

import type { FocusEvent } from 'react'
import { BTN_SECONDARY } from '../../components/ui'

export type Section = { id: string; label: string }

/** `sections` is not stored: withHeadingIds (../outline.ts) fills it in when the page is drawn. */
export type JumpBarBlock = { blockType: 'jumpBar'; sections?: Section[] }

/** Browsers leave a half-hidden link where it is when it gets the keyboard focus. Not on a tap: the link would move away. */
function showFocused({ target }: FocusEvent<HTMLElement>) {
  if (target.matches(':focus-visible')) target.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

/**
 * One link per section of the page. Phones: a single row that swipes sideways,
 * up to both screen edges, where the links fade out. The padding is as wide as
 * the fade, so the first and the last link are never faded at the row's ends.
 * `data-jump-bar` turns on smooth scrolling for the page (app/(frontend)/layout.tsx).
 */
export function JumpBarComponent({ sections = [] }: JumpBarBlock) {
  if (sections.length < 2) return null
  return (
    <nav aria-label="Abschnitte dieser Seite" data-jump-bar className="pt-6">
      <ul
        onFocus={showFocused}
        className="-mx-4 my-0 flex list-none gap-2 overflow-x-auto scroll-pr-10 scroll-pl-4 py-1.5 pr-10 pl-4 [mask-image:linear-gradient(to_right,transparent,black_1rem,black_calc(100%_-_2.5rem),transparent)] [scrollbar-width:none] md:mx-0 md:flex-wrap md:overflow-visible md:px-0 md:[mask-image:none]"
      >
        {sections.map(({ id, label }) => (
          <li key={id} className="shrink-0 md:shrink">
            <a
              href={`#${id}`}
              className={`flex min-h-11 items-center rounded-[8px] px-3 text-[15px] font-semibold whitespace-nowrap md:whitespace-normal ${BTN_SECONDARY}`}
            >
              {label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}
