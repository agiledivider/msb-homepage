/**
 * Page titles never hyphenate a word written in capitals (S4.11).
 *
 * Safari ignores the minimum word length of S4.10 and split "SISTRIX" into
 * "SIS-TRIX" on the iPhone. Names and abbreviations in capitals keep their
 * shape and move to the next line whole; ordinary words still hyphenate.
 */
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { TitleText } from '@/components/TitleText'
import { titleSegments } from '@/lib/titleSegments'

const kept = (title: string) =>
  titleSegments(title)
    .filter((s) => s.kind === 'unhyphenated')
    .map((s) => s.text)

describe('titleSegments', () => {
  it.each([
    ['Zwei neue Laser dank SISTRIX – danke für das Weihnachtsgeschenk!', ['SISTRIX']],
    ['Workshop Grundlagen CNC-Fräse / Einweisung Yeti', ['CNC']],
    ['UV-Laser und MOPA-Faserlaser', ['UV', 'MOPA']],
    ['ÖPNV-Ticket', ['ÖPNV']],
    ['Offene Tür', []],
    ['MakerSpace Bonn', []],
    ['3D-Druck', []],
    ['', []],
  ])('%s → %j', (title, expected) => {
    expect(kept(title)).toEqual(expected)
  })

  it('keeps every character in order', () => {
    for (const title of ['Zwei neue Laser dank SISTRIX – danke!', 'A CNC, UV & MOPA', '  SISTRIX  ', 'Löten'])
      expect(
        titleSegments(title)
          .map((s) => s.text)
          .join(''),
      ).toBe(title)
  })
})

describe('TitleText', () => {
  it('wraps capitals words in a span that is never hyphenated', () => {
    const html = renderToStaticMarkup(createElement(TitleText, { text: 'Zwei neue Laser dank SISTRIX – danke' }))
    expect(html).toBe('Zwei neue Laser dank <span class="hyphens-manual">SISTRIX</span> – danke')
  })

  it('renders a title without capitals words as plain text', () => {
    expect(renderToStaticMarkup(createElement(TitleText, { text: 'Offene Tür' }))).toBe('Offene Tür')
  })
})
