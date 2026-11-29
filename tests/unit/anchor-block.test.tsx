/**
 * Sprungmarken in a Prose text become stable ids, so other sites can link to a
 * section (/datenschutz#tickets) no matter how its heading is worded.
 */
import type { SerializedEditorState } from '@payloadcms/richtext-lexical/lexical'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ANCHOR_PATTERN } from '@/blocks/Anchor/config'
import { ProseComponent } from '@/blocks/Prose/Component'

const text = (s: string) => ({ type: 'text', text: s, format: 0, style: '', mode: 'normal', detail: 0, version: 1 })
const anchor = (name: string) => ({
  type: 'block',
  version: 2,
  format: '',
  fields: { id: 'a1', blockName: '', blockType: 'anchor', anchor: name },
})
const proseWith = (...children: object[]) =>
  ({
    root: { type: 'root', version: 1, format: '', indent: 0, direction: 'ltr', children },
  }) as unknown as SerializedEditorState

const render = (body: SerializedEditorState) =>
  renderToStaticMarkup(createElement(ProseComponent, { blockType: 'prose', body }))

describe('Sprungmarke', () => {
  it('renders an element with the anchor as id, right before its section', () => {
    const html = render(
      proseWith(anchor('tickets'), {
        type: 'heading',
        tag: 'h2',
        version: 1,
        format: '',
        indent: 0,
        direction: 'ltr',
        children: [text('Tickets')],
      }),
    )
    expect(html).toMatch(/<span[^>]*id="tickets"[^>]*><\/span><h2[^>]*>Tickets<\/h2>/)
  })

  it.each(['tickets', 'zulip', 'vereins-konto', 'a1'])('accepts %s', (name) => {
    expect(ANCHOR_PATTERN.test(name)).toBe(true)
  })

  it.each(['Tickets', 'mit leer', '-tickets', 'tickets-', 'tick--ets', 'ä', ''])('rejects %j', (name) => {
    expect(ANCHOR_PATTERN.test(name)).toBe(false)
  })
})
