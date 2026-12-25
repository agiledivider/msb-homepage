import { Fragment } from 'react'
import type { GuideChapter, GuidePart } from '@/plugins/mcp/guide/format'

/** Splits off what stands in backticks and web addresses; both stay in the result. */
const PIECES = /(`[^`]+`|https:\/\/[^\s`]+)/

/** Text with its `backticks` as code and its web addresses as links. */
function Inline({ text }: { text: string }) {
  return text.split(PIECES).map((piece, i) => {
    // biome-ignore-start lint/suspicious/noArrayIndexKey: fixed text, never reordered
    if (piece.startsWith('`')) return <code key={i}>{piece.slice(1, -1)}</code>
    if (piece.startsWith('https://'))
      return (
        <a key={i} href={piece}>
          {piece}
        </a>
      )
    return <Fragment key={i}>{piece}</Fragment>
    // biome-ignore-end lint/suspicious/noArrayIndexKey: fixed text, never reordered
  })
}

function Part({ part }: { part: GuidePart }) {
  if (typeof part === 'string')
    return (
      <p>
        <Inline text={part} />
      </p>
    )
  if ('code' in part) return <pre>{part.code}</pre>
  return (
    <ul>
      {part.list.map((item) => (
        <li key={item}>
          <Inline text={item} />
        </li>
      ))}
    </ul>
  )
}

/** The guide for people: the same chapters the AI gets as Markdown (src/plugins/mcp/guide). */
export function GuideText({ chapters }: { chapters: GuideChapter[] }) {
  return chapters.map((chapter) => (
    <section key={chapter.title} className="msb-guide">
      <h2>{chapter.title}</h2>
      {chapter.sections.map((section) => (
        <section key={section.title}>
          <h3>{section.title}</h3>
          {section.parts.map((part) => (
            <Part key={JSON.stringify(part)} part={part} />
          ))}
        </section>
      ))}
    </section>
  ))
}
