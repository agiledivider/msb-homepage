/** The general blocks /verein is built from: Zwei Spalten, Zitat, Zeitleiste, Werte (S3.7). */
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { type ColumnsBlock, ColumnsComponent } from '@/blocks/Columns/Component'
import { SPLITS } from '@/blocks/Columns/config'
import { QuoteComponent } from '@/blocks/Quote/Component'
import { TimelineComponent } from '@/blocks/Timeline/Component'
import { ValuesComponent } from '@/blocks/Values/Component'

const milestones = [
  { id: 'a', year: '2017', text: 'Gründung.' },
  { id: 'b', year: '2018', text: 'Eröffnung.' },
]
const cards = [{ id: 'c', title: 'Für alle', text: 'Jede:r ist willkommen.' }]

describe('Zwei Spalten', () => {
  const columns = (split: ColumnsBlock['split']) =>
    renderToStaticMarkup(
      createElement(ColumnsComponent, {
        blockType: 'columns',
        split,
        left: [{ blockType: 'quote', text: 'Links' }],
        right: [{ blockType: 'timeline', title: 'RECHTS', items: [{ year: '2017', text: 'x' }] }],
      }),
    )

  it.each(SPLITS.map((s) => s.value))('has a grid for split %s', (split) => {
    expect(columns(split)).toMatch(/lg:grid-cols-(2|\[\dfr_\dfr\])/)
  })

  it('renders the left column before the right one (that order on phones)', () => {
    const html = columns('3-2')
    expect(html.indexOf('Links')).toBeLessThan(html.indexOf('RECHTS'))
  })

  it('falls back to 3:2 for an unknown split', () => {
    expect(columns('9-9' as never)).toContain('lg:grid-cols-[3fr_2fr]')
  })
})

describe('content blocks', () => {
  it('Zitat adds German quotation marks', () => {
    expect(renderToStaticMarkup(createElement(QuoteComponent, { blockType: 'quote', text: 'Machen!' }))).toContain(
      '„Machen!“',
    )
  })

  it('Zeitleiste shows title, years and texts', () => {
    const html = renderToStaticMarkup(
      createElement(TimelineComponent, { blockType: 'timeline', title: 'DIE KURZE GESCHICHTE', items: milestones }),
    )
    for (const text of ['DIE KURZE GESCHICHTE', '2017', 'Eröffnung.']) expect(html).toContain(text)
  })

  it('Werte shows each card', () => {
    const html = renderToStaticMarkup(createElement(ValuesComponent, { blockType: 'values', items: cards }))
    expect(html).toContain('Für alle')
  })

  it.each([
    ['Zitat', () => createElement(QuoteComponent, { blockType: 'quote', text: '' })],
    ['Zeitleiste', () => createElement(TimelineComponent, { blockType: 'timeline', items: [] })],
    ['Werte', () => createElement(ValuesComponent, { blockType: 'values', items: [] })],
    ['Zwei Spalten', () => createElement(ColumnsComponent, { blockType: 'columns', left: [], right: [] })],
  ])('%s renders nothing when empty', (_label, el) => {
    expect(renderToStaticMarkup(el())).toBe('')
  })
})
