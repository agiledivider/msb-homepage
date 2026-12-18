import { Fragment } from 'react'
import { titleSegments } from '@/lib/titleSegments'

/**
 * The text of a page title: words in capitals (SISTRIX, CNC) are never
 * hyphenated, everything else hyphenates as its heading allows (S4.10, S4.11).
 */
export function TitleText({ text }: { text: string }) {
  return titleSegments(text).map((s, i) =>
    s.kind === 'unhyphenated' ? (
      // biome-ignore lint/suspicious/noArrayIndexKey: segments are derived from a fixed string and never reorder
      <span key={i} className="hyphens-manual">
        {s.text}
      </span>
    ) : (
      // biome-ignore lint/suspicious/noArrayIndexKey: segments are derived from a fixed string and never reorder
      <Fragment key={i}>{s.text}</Fragment>
    ),
  )
}
