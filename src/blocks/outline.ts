import type { MsbBlock } from '../components/RenderBlocks'
import { slugify } from '../fields/slug'
import { normalize } from '../lib/search/text'
import type { ColumnsBlock } from './Columns/Component'
import { shownDocuments } from './Documents/Component'
import type { Section } from './JumpBar/Component'
import { shownPeople } from './People/Component'
import { shownPress } from './Press/Component'
import { isSectionHeading, isVisible, nodeText, type RichTextNode, shownNodes } from './Prose/headings'
import { shownSupporters } from './Supporters/Component'
import { shownEntries } from './Timeline/Component'
import { shownValues } from './Values/Component'
import { workshopCards } from './Workshops/Component'

/**
 * The sections of a page, read from its blocks (S3.6): every section heading
 * gets an id, and the Sprungleiste lists the headings that have content.
 */

/** `overBlocks`: the heading stands above whole blocks, which may have headings of their own. */
type Heading = { text: string; overBlocks?: boolean }
/** What a block shows, in reading order. 'end' closes a section: what follows is not its content. */
type Item = Heading | 'content' | 'end'
/** Every block but Zwei Spalten, which only holds others. */
type Leaf = Exclude<MsbBlock, ColumnsBlock>

/** Heading as plain text: no soft hyphens or other invisible characters, no line breaks. */
export const cleanLabel = (text: string) =>
  text
    .replace(/[\u00AD\u200B\u2060\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim()

const content = (shown: unknown): Item[] => (shown ? ['content'] : [])
/** A block that is one section: its heading, if it has one, then what it shows. */
const section = (heading: string | null | undefined, shown: unknown): Item[] => [
  ...(heading ? [{ text: heading }] : []),
  ...content(shown),
  'end',
]
/** The same for a block that disappears, heading included, when it has nothing to show. */
const sectionIfAny = (heading: string | null | undefined, shown: unknown[]): Item[] =>
  shown.length ? section(heading, true) : []

/**
 * One entry per block type, so a new block doesn't compile without one.
 * An empty list means the block shows nothing. `workshops`: how many cards the
 * Werkstatt-Wand has; they come from their own collection, not from the block.
 */
const OUTLINE: {
  [T in Leaf['blockType']]: (block: Extract<Leaf, { blockType: T }>, workshops: number) => Item[]
} = {
  hero: (b) => content(b.faces?.length),
  pageIntro: () => ['content'], // the page's own title, not a section
  jumpBar: () => [],
  sectionHeading: (b) => [{ text: b.heading, overBlocks: true }],
  prose: (b) =>
    shownNodes(b.body).flatMap((node) =>
      isSectionHeading(node) ? [{ text: nodeText(node) }] : content(isVisible(node)),
    ),
  people: (b) => sectionIfAny(b.heading, shownPeople(b)),
  press: (b) => sectionIfAny(b.heading, shownPress(b)),
  documents: (b) => sectionIfAny(b.heading, shownDocuments(b)),
  supporters: (b) => sectionIfAny(b.heading, shownSupporters(b)),
  timeline: (b) => sectionIfAny(b.title, shownEntries(b)),
  donate: (b) => section(b.heading, b.intro || b.bank?.iban || b.paypalUrl || b.betterplaceUrl || b.receipt),
  ctaBand: (b) => section(b.heading, b.text || b.primary?.label || b.secondary?.label),
  workshops: (b, workshops) => section(b.heading, workshops || b.hint || b.hintCta?.url),
  eventFeed: (b) => section(b.heading, b.events?.length),
  eventsList: (b) => content(b.events?.length || b.sidebar?.bigEvents?.length || b.sidebar?.infoText),
  joinOptions: (b) => content(b.options?.length || b.location),
  quote: (b) => content(b.text),
  values: (b) => content(shownValues(b).length),
}

/** Names of the Sprungmarken on the page. Other sites link to them, so no heading may take one. */
function anchorNames(blocks: MsbBlock[]): string[] {
  const inNodes = (nodes: RichTextNode[]): string[] =>
    nodes.flatMap((n) => [
      ...(n.fields?.blockType === 'anchor' && n.fields.anchor ? [n.fields.anchor] : []),
      ...inNodes(n.children ?? []),
    ])
  return blocks.flatMap((b) => {
    if (b.blockType === 'columns') return anchorNames([...(b.left ?? []), ...(b.right ?? [])])
    return b.blockType === 'prose' ? inNodes(shownNodes(b.body)) : []
  })
}

/** Hands out readable ids: "Menschen & Räume" → menschen-raeume, the second time menschen-raeume-2. */
function idMaker(taken: Iterable<string>) {
  const used = new Set(taken)
  return (heading: string) => {
    const base = slugify(normalize(heading.normalize('NFC'))) || 'abschnitt'
    let id = base
    for (let n = 2; used.has(id); n++) id = `${base}-${n}`
    used.add(id)
    return id
  }
}

type Placed = (Heading & { id: string }) | 'content' | 'end'
const isHeading = <T extends Item>(item: T | undefined): item is Exclude<T, string> => typeof item === 'object'

/** Does the heading have content? `next` is what follows it on the page. */
const hasContent = (heading: Heading, next: Item | undefined) =>
  next === 'content' || Boolean(heading.overBlocks && isHeading(next) && !next.overBlocks)

/**
 * The blocks of a page, ready to draw: each with the ids of its section
 * headings (`headingIds`, in reading order), the Sprungleiste with its sections.
 */
export async function withHeadingIds(blocks: MsbBlock[]): Promise<MsbBlock[]> {
  const workshops = blocks.some((b) => b.blockType === 'workshops') ? (await workshopCards(false)).length : 0
  const takeId = idMaker(anchorNames(blocks))
  const page: Placed[] = []

  const place = <B extends Leaf>(block: B): B => {
    // Indexing by a union loses the link to the block, as in RenderBlocks. Unknown types draw nothing.
    const outline = OUTLINE[block.blockType] as ((b: B, workshops: number) => Item[]) | undefined
    const items = (outline?.(block, workshops) ?? []).map((item): Placed => {
      if (!isHeading(item)) return item
      const text = cleanLabel(item.text)
      return { ...item, text, id: takeId(text) }
    })
    page.push(...items)
    return { ...block, headingIds: items.filter(isHeading).map((h) => h.id) }
  }
  /** What stands in one column is never the content of a heading in the other. */
  const placeColumn = <B extends Leaf>(column?: B[] | null) => {
    const before = page.length
    const placed = column?.map(place)
    if (page.length > before) page.push('end')
    return placed
  }

  // `left` before `right`: that is the reading order on phones.
  const placed = blocks.map((block) =>
    block.blockType === 'columns'
      ? { ...block, left: placeColumn(block.left), right: placeColumn(block.right) }
      : place(block),
  )
  const sections = page.flatMap((item, i): Section[] =>
    isHeading(item) && item.text && hasContent(item, page[i + 1]) ? [{ id: item.id, label: item.text }] : [],
  )
  return placed.map((block) => (block.blockType === 'jumpBar' ? { ...block, sections } : block))
}
