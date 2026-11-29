import { BlocksFeature, lexicalEditor } from '@payloadcms/richtext-lexical'
import type { Block } from 'payload'
import { Anchor } from '../Anchor/config'

/** Prose — a plain long-form rich-text block for legal / content pages
 *  (Impressum, Datenschutz, AGB …). Renders a single readable measure column. */
export const Prose: Block = {
  slug: 'prose',
  interfaceName: 'ProseBlock',
  labels: { singular: 'Text / Prosa', plural: 'Text / Prosa' },
  fields: [
    {
      name: 'body',
      type: 'richText',
      required: true,
      label: 'Text',
      // Sprungmarken let other sites link to one section (/datenschutz#tickets).
      editor: lexicalEditor({
        features: ({ defaultFeatures }) => [...defaultFeatures, BlocksFeature({ blocks: [Anchor] })],
      }),
    },
  ],
}
