import type { SerializedEditorState, SerializedLexicalNode } from '@payloadcms/richtext-lexical/lexical'
import { hasText } from '@payloadcms/richtext-lexical/shared'

export type RichTextNode = SerializedLexicalNode & {
  tag?: string
  text?: string
  children?: RichTextNode[]
  fields?: { blockType?: string; anchor?: string | null }
}

/** The nodes that ProseComponent draws; none when it draws nothing. */
export const shownNodes = (body?: SerializedEditorState | null): RichTextNode[] =>
  body && hasText(body) ? (body.root.children as RichTextNode[]) : []

export const nodeText = (node: RichTextNode): string =>
  node.type === 'linebreak' ? ' ' : (node.text ?? node.children?.map(nodeText).join('') ?? '')

/** A heading that starts a section of the page; h3 and below divide a section. */
export const isSectionHeading = (node: RichTextNode) =>
  node.type === 'heading' && (node.tag === 'h1' || node.tag === 'h2') && nodeText(node).trim() !== ''

/** Something to read or see: not an empty line, a divider or an invisible Sprungmarke. */
export const isVisible = (node: RichTextNode): boolean =>
  node.type === 'upload' ||
  (node.type === 'block' && node.fields?.blockType !== 'anchor') ||
  Boolean(node.text?.trim()) ||
  Boolean(node.children?.some(isVisible))
