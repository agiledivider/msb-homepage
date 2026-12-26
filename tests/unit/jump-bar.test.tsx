/** The Sprungleiste (S3.6): which sections a page has, their ids, and the bar itself. */
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { msbBlocks } from '@/blocks'
import { JumpBarComponent, type Section } from '@/blocks/JumpBar/Component'
import { withHeadingIds } from '@/blocks/outline'
import { type MsbBlock, RenderBlocks } from '@/components/RenderBlocks'
import { doc, p, t } from '@/seed/lexical'
import { elementAt } from '../helpers/elementAt'

const workshops = vi.hoisted(() => ({ docs: [] as object[] }))
vi.mock('@/lib/publicData', () => ({ findForRequest: async () => workshops }))

type Type = MsbBlock['blockType']
type Of<T extends Type> = Extract<MsbBlock, { blockType: T }>
const heading = (text: string, tag = 'h2') => ({ type: 'heading', tag, version: 1, children: [t(text)] })
const anchor = (name: string) => ({ type: 'block', version: 2, fields: { blockType: 'anchor', anchor: name } })
const prose = (...nodes: object[]) => ({ blockType: 'prose', body: doc(nodes as never) }) as unknown as Of<'prose'>
const people = (title: string | null, n = 1): Of<'people'> => ({
  blockType: 'people',
  heading: title,
  people: Array.from({ length: n }, (_, i) => ({ name: `Person ${i}`, role: 'Vorstand' })),
})
const timeline = (title: string, n = 1): Of<'timeline'> => ({
  blockType: 'timeline',
  title,
  items: Array.from({ length: n }, () => ({ year: '2017', text: 'Gründung.' })),
})
const above = (text: string): MsbBlock => ({ blockType: 'sectionHeading', heading: text })
const bar: MsbBlock = { blockType: 'jumpBar' }

const sectionsOf = async (...blocks: MsbBlock[]): Promise<Section[]> => {
  const first = elementAt(await withHeadingIds([bar, ...blocks]), 0)
  return first.blockType === 'jumpBar' ? (first.sections ?? []) : []
}
const labels = async (...blocks: MsbBlock[]) => (await sectionsOf(...blocks)).map((s) => s.label)
const ids = async (...blocks: MsbBlock[]) => (await sectionsOf(...blocks)).map((s) => s.id)

const page = async (blocks: MsbBlock[]) => {
  const { prerender } = await import('react-dom/static')
  const { prelude } = await prerender(createElement(RenderBlocks, { blocks }))
  return new Response(prelude).text()
}

describe('the sections of a page', () => {
  it('come from heading fields, rich text and the timeline title, in reading order, left column first', async () => {
    expect(
      await labels(
        { blockType: 'pageIntro', headline: 'Der Verein' },
        {
          blockType: 'columns',
          left: [prose(heading('Was ist das?'), p(t('Text')), heading('Detail', 'h3'), p(t('x'))), people('Menschen')],
          right: [timeline('Die kurze Geschichte')],
        },
        { blockType: 'values', items: [{ title: 'Für alle' }] },
        { blockType: 'quote', text: 'Machen!' },
        above('Das suchen wir'),
        prose(p(t('Holz'))),
      ),
    ).toEqual(['Was ist das?', 'Menschen', 'Die kurze Geschichte', 'Das suchen wir'])
  })

  it('leave out blocks that show nothing', async () => {
    const noFile = { title: 'Satzung', version: '1', document: null }
    expect(
      await labels(
        people('Leer', 0),
        timeline('Leer', 0),
        { blockType: 'press', heading: 'Leer', items: [{ outlet: 'GA', title: 'Ohne Link', date: '2026-01-01' }] },
        { blockType: 'documents', heading: 'Leer', items: [noFile] },
        { blockType: 'supporters', heading: 'Leer', supporters: [] },
        { blockType: 'donate', heading: 'Leer' },
        { blockType: 'eventFeed', heading: 'Leer', events: [] },
        { blockType: 'ctaBand', heading: 'Leer' },
        people(null),
        people('Voll'),
      ),
    ).toEqual(['Voll'])
  })

  it('leave out headings with nothing below them', async () => {
    expect(await labels(prose(heading('Leer'), p(), heading('Voll'), p(t('Text')), heading('Leer')))).toEqual(['Voll'])
    expect(await labels(above('Leer'), above('Voll'), prose(p(t('Text'))), above('Leer'), people('Leer', 0))).toEqual([
      'Voll',
    ])
    // What stands in the right column doesn't belong to the last heading on the left.
    expect(
      await labels({ blockType: 'columns', left: [prose(heading('Leer'))], right: [prose(p(t('Text')))] }),
    ).toEqual([])
  })

  it('count a block below a heading as its content, also when the block has its own heading', async () => {
    expect(await labels(above('Über uns'), people('Menschen'))).toEqual(['Über uns', 'Menschen'])
    expect(await labels(prose(heading('Satzung')), prose(p(t('Text'))))).toEqual(['Satzung'])
  })

  it('has the workshops only when there are some', async () => {
    const wall: MsbBlock = { blockType: 'workshops', heading: 'Werkstätten' }
    expect(await labels(wall)).toEqual([])
    workshops.docs = [{ title: 'Holz', slug: 'holz' }]
    expect(await labels(wall)).toEqual(['Werkstätten'])
    workshops.docs = []
  })

  it('have clean names: no soft hyphens, no line breaks', async () => {
    expect(await sectionsOf(people('Ansprech\u00ADpartner\n & \u200BRäume '))).toEqual([
      { label: 'Ansprechpartner & Räume', id: 'ansprechpartner-raeume' },
    ])
  })
})

describe('the ids', () => {
  it.each([
    ['Größe & Übung', 'groesse-uebung'],
    ['Gro\u0308ße', 'groesse'], // ö typed as o + dots, as macOS does in file names
    ['Café', 'cafe'],
    ['→ !', 'abschnitt'],
  ])('%j becomes %s', async (title, id) => {
    expect(await ids(people(title))).toEqual([id])
  })

  it('are unique, also for equal headings', async () => {
    expect(await ids(people('Team'), people('Team 2'), people('Team'), people('team'))).toEqual([
      'team',
      'team-2',
      'team-3',
      'team-4',
    ])
  })

  it('never take the name of a Sprungmarke, wherever it stands', async () => {
    const blocks: MsbBlock[] = [
      people('Tickets'),
      { blockType: 'columns', left: [prose(anchor('tickets'), heading('Tickets'), p(t('Text')))] },
    ]
    expect(await ids(...blocks)).toEqual(['tickets-2', 'tickets-3'])
    expect((await page(blocks)).match(/id="[^"]+"/g)).toEqual(['id="tickets-2"', 'id="tickets"', 'id="tickets-3"'])
  })
})

describe('the bar', () => {
  const show = (sections?: Section[]) =>
    renderToStaticMarkup(createElement(JumpBarComponent, { blockType: 'jumpBar', sections }))
  const two = [
    { id: 'a', label: 'Eins' },
    { id: 'b', label: 'Zwei' },
  ]

  it('is a named navigation with plain links', () => {
    const html = show(two)
    expect(html).toMatch(/<nav aria-label="Abschnitte dieser Seite"/)
    expect(html).toMatch(/<a href="#a"[^>]*>Eins<\/a>.*<a href="#b"[^>]*>Zwei<\/a>/)
  })

  it.each([[undefined], [[]], [two.slice(1)]])('shows nothing for %j', (sections) => {
    expect(show(sections)).toBe('')
  })
})

/** Every block type, once with content and once empty; a new block doesn't compile without both. */
const SAMPLES: { [T in Type]: { full: Of<T>; empty?: Of<T> } } = {
  hero: { full: { blockType: 'hero', faces: [{ headline: 'Bau was' }] }, empty: { blockType: 'hero', faces: [] } },
  pageIntro: { full: { blockType: 'pageIntro', headline: 'Titel' } },
  jumpBar: { full: { blockType: 'jumpBar' } },
  sectionHeading: { full: { blockType: 'sectionHeading', heading: 'H' } },
  prose: { full: prose(heading('H'), p(t('Text'))), empty: prose(p()) },
  people: { full: people('H'), empty: people('H', 0) },
  timeline: { full: timeline('H'), empty: timeline('H', 0) },
  press: {
    full: { blockType: 'press', heading: 'H', items: [{ outlet: 'GA', title: 'T', date: '2026-01-01', url: '/x' }] },
    empty: { blockType: 'press', heading: 'H', items: [{ outlet: 'GA', title: 'T', date: '2026-01-01' }] },
  },
  documents: {
    full: { blockType: 'documents', heading: 'H', items: [{ title: 'T', version: '1', document: { url: '/x' } }] },
    empty: { blockType: 'documents', heading: 'H', items: [{ title: 'T', version: '1', document: 7 }] },
  },
  supporters: {
    full: { blockType: 'supporters', heading: 'H', supporters: [{ name: 'S', current: false }] },
    empty: { blockType: 'supporters', heading: 'H', supporters: [] },
  },
  donate: { full: { blockType: 'donate', heading: 'H', paypalUrl: 'https://example.org' } },
  ctaBand: { full: { blockType: 'ctaBand', heading: 'H', text: 'T' } },
  workshops: { full: { blockType: 'workshops', heading: 'H', hint: 'T' } },
  eventFeed: { full: { blockType: 'eventFeed', heading: 'H', events: [{ title: 'E' }] } },
  eventsList: {
    full: { blockType: 'eventsList', events: [{ title: 'E' }] },
    empty: { blockType: 'eventsList', events: [] },
  },
  joinOptions: {
    full: { blockType: 'joinOptions', options: [{ title: 'O' }] },
    empty: { blockType: 'joinOptions', options: [], location: null },
  },
  quote: { full: { blockType: 'quote', text: 'Q' }, empty: { blockType: 'quote', text: '' } },
  values: { full: { blockType: 'values', items: [{ title: 'V' }] }, empty: { blockType: 'values', items: [] } },
  columns: {
    full: { blockType: 'columns', left: [people('H')] },
    empty: { blockType: 'columns', left: [], right: [] },
  },
}

describe('the outline matches what the blocks draw', () => {
  const text = (html: string) => html.replace(/<[^>]*>/g, '').trim()
  /** Does the block count as content below a heading? */
  const counts = async (block: MsbBlock) => (await labels(above('Darüber'), block)).includes('Darüber')

  it('knows every block of the CMS', () => {
    expect(Object.keys(SAMPLES).sort()).toEqual(msbBlocks.map((b) => b.slug).sort())
  })

  it.each(Object.entries(SAMPLES))('%s', async (_type, { full, empty }) => {
    const html = await page([full])
    for (const [h2] of html.matchAll(/<h2[^>]*>/g)) expect(h2, 'a section heading without id').toContain(' id="')
    for (const id of await ids(full)) expect(html).toContain(`id="${id}"`)
    if (full.blockType !== 'sectionHeading') expect(await counts(full)).toBe(text(html) !== '')
    if (empty) {
      expect(text(await page([empty]))).toBe('')
      expect(await counts(empty)).toBe(false)
    }
  })
})
