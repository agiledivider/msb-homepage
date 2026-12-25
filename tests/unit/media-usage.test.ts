/** S9.8: which stored values count as "uses this medium" (pure walk over schema and data). */
import type { Field } from 'payload'
import { describe, expect, it } from 'vitest'
import { linksToFile, usesMedium } from '@/lib/mediaUsage/uses'

const medium = { id: 7, files: ['satzung.pdf', 'satzung-400x300.jpg'] }

const image: Field = { name: 'image', type: 'upload', relationTo: 'media' }
const card = { slug: 'card', fields: [image] }
/** An editor as Payload sanitizes it: per node type, a function that names the fields inside. */
const editor = {
  editorConfig: {
    features: {
      getSubFields: new Map<string, (args: { node?: { fields: { blockType: string } } }) => Field[] | null | undefined>(
        [
          ['block', ({ node }) => (node?.fields.blockType === 'card' ? [image] : undefined)],
          // Payload's upload node only knows its extra fields when asked without a node.
          ['upload', ({ node }) => (node ? null : [{ ...image, name: 'poster' } as Field])],
        ],
      ),
    },
  },
}
const body = { name: 'body', type: 'richText', editor } as unknown as Field
const text: Field = { name: 'text', type: 'text' }
const richText = (...children: unknown[]) => ({ body: { root: { type: 'root', children } } })
const inParagraph = (node: unknown) => richText({ type: 'paragraph', children: [node] })

describe('usesMedium', () => {
  it.each<[string, Field[], object]>([
    ['an upload field', [image], { image: 7 }],
    ['a populated upload field', [image], { image: { id: 7 } }],
    ['an id stored as text', [image], { image: '7' }],
    ['a field for several media', [{ ...image, hasMany: true } as Field], { image: [3, 7] }],
    ['a relationship', [{ name: 'file', type: 'relationship', relationTo: 'media' }], { file: 7 }],
    [
      'a relationship to several collections',
      [{ name: 'any', type: 'relationship', relationTo: ['pages', 'media'] }],
      { any: { relationTo: 'media', value: 7 } },
    ],
    ['a row', [{ type: 'row', fields: [image] }], { image: 7 }],
    ['a group', [{ name: 'g', type: 'group', fields: [image] }], { g: { image: 7 } }],
    ['an unnamed tab', [{ type: 'tabs', tabs: [{ label: 'T', fields: [image] }] }], { image: 7 }],
    ['a named tab', [{ type: 'tabs', tabs: [{ name: 't', fields: [image] }] }], { t: { image: 7 } }],
    ['an array', [{ name: 'a', type: 'array', fields: [image] }], { a: [{ image: 1 }, { image: 7 }] }],
    [
      'a block inside a block',
      [
        {
          name: 'layout',
          type: 'blocks',
          blocks: [{ slug: 'columns', fields: [{ name: 'left', type: 'blocks', blocks: [card] }] }],
        },
      ],
      { layout: [{ blockType: 'columns', left: [{ blockType: 'card', image: 7 }] }] },
    ],
    ['a picture in rich text', [body], inParagraph({ type: 'upload', relationTo: 'media', value: 7 })],
    ['a populated picture in rich text', [body], richText({ type: 'upload', relationTo: 'media', value: { id: 7 } })],
    [
      'an extra field of a picture in rich text',
      [body],
      richText({ type: 'upload', relationTo: 'media', value: 1, fields: { poster: 7 } }),
    ],
    ['a block in rich text', [body], inParagraph({ type: 'block', fields: { blockType: 'card', image: 7 } })],
    [
      'an internal link in rich text',
      [body],
      inParagraph({ type: 'link', fields: { linkType: 'internal', doc: { relationTo: 'media', value: 7 } } }),
    ],
    [
      'a plain link in rich text',
      [body],
      inParagraph({ type: 'link', fields: { linkType: 'custom', url: '/api/media/file/satzung.pdf' } }),
    ],
    [
      'a link field',
      [{ name: 'cta', type: 'group', fields: [text] }],
      { cta: { text: '/api/media/file/satzung.pdf' } },
    ],
  ])('finds it in %s', (_, fields, doc) => {
    expect(usesMedium(fields, doc, medium)).toBe(true)
    expect(usesMedium(fields, doc, { id: 99, files: ['other.pdf'] })).toBe(false)
  })

  it.each<[string, Field[], object]>([
    ['an empty field', [image], { image: null }],
    ['the same id in another collection', [{ name: 'w', type: 'relationship', relationTo: 'workshops' }], { w: 7 }],
    ['the same number elsewhere', [{ name: 'n', type: 'number' }], { id: 7, n: 7 }],
    [
      'the same id of another collection in rich text',
      [body],
      richText({ type: 'relationship', relationTo: 'blog', value: 7 }),
    ],
    ['the file name without a link', [text], { text: 'satzung.pdf' }],
  ])('does not mistake %s for a use', (_, fields, doc) => {
    expect(usesMedium(fields, doc, medium)).toBe(false)
  })
})

describe('linksToFile', () => {
  it.each([
    ['/api/media/file/satzung.pdf', true],
    ['/media/satzung.pdf', true],
    ['https://example.org/api/media/file/satzung.pdf?v=2#page=3', true],
    ['Siehe /api/media/file/satzung.pdf.', true],
    ['<a href="/api/media/file/satzung.pdf">', true],
    ['/_next/image?url=%2Fapi%2Fmedia%2Ffile%2Fsatzung-400x300.jpg&w=640', true],
    ['100 % sicher: /api/media/file/satzung.pdf', true],
    ['/api/media/file/satzung.pdf.zip und /api/media/file/satzung.pdf', true],
    ['/api/media/file/satzung.pdf.zip', false],
    ['/api/media/file/alte-satzung.pdf', false],
    ['/downloads/satzung.pdf', false],
  ])('%s → %s', (link, expected) => {
    expect(linksToFile(link, medium.files)).toBe(expected)
  })

  it('reads encoded and differently composed umlauts and spaces', () => {
    const files = ['Übersicht 1.pdf']
    expect(linksToFile('/api/media/file/%C3%9Cbersicht%201.pdf', files)).toBe(true)
    expect(linksToFile('/api/media/file/Übersicht 1.pdf'.normalize('NFD'), files)).toBe(true)
  })
})
