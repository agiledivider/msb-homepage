import { JUMP_TARGET } from '../../components/ui'
import type { HeadingIds } from '../fields'

type Item = { id?: string | null; year?: string | null; text?: string | null }

export type TimelineBlock = {
  blockType: 'timeline'
  headingIds?: HeadingIds
  title?: string | null
  items?: Item[] | null
}

/** The entries the block shows; without any it disappears. */
export const shownEntries = ({ items }: Pick<TimelineBlock, 'items'>) => items ?? []

/** The dated-entries card. The title is stored as normal text and drawn in capitals, so the Sprungleiste can show it. */
export function TimelineComponent({ title, headingIds, items }: TimelineBlock) {
  const shown = shownEntries({ items })
  if (!shown.length) return null
  return (
    <div className="pt-11 first:pt-0">
      <div id={headingIds?.[0]} className={`rounded-[14px] border border-line bg-card p-6 ${JUMP_TARGET}`}>
        {title ? <div className="mb-4 font-mono text-[14px] tracking-[.06em] text-muted uppercase">{title}</div> : null}
        <div className="flex flex-col">
          {shown.map((m, i) => {
            const last = i === shown.length - 1
            return (
              <div
                key={m.id ?? `${m.year}-${i}`}
                className={`ml-2 grid grid-cols-[64px_1fr] gap-3.5 pl-[18px] ${
                  last ? 'border-l-2 border-transparent' : 'border-l-2 border-line pb-4'
                }`}
              >
                <span className="font-sans text-[16px] font-bold text-brand-text">{m.year}</span>
                <span className="text-[14px] leading-[1.5] text-ink">{m.text}</span>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
