/** S10.5: people who search for a workshop "in Bonn" find our pages, and editors see when a page says too little. */
import { describe, expect, it } from 'vitest'
import {
  introHint,
  MIN_INTRO_CHARS,
  MIN_PAGE_WORDS,
  pageTextHint,
  workshopDescription,
  workshopPageTitle,
  workshopWords,
} from '@/lib/workshopSeo'

describe('page title', () => {
  it.each([
    ['Holzwerkstatt', 'Holzwerkstatt in Bonn'],
    ['Offene Werkstatt', 'Offene Werkstatt in Bonn'],
    ['3D-Druck', '3D-Druck: offene Werkstatt in Bonn'],
    ['Laser & CNC', 'Laser & CNC: offene Werkstatt in Bonn'],
    ['Fahrradwerkstatt Bonn', 'Fahrradwerkstatt Bonn'],
    ['Repair Café Bonn', 'Repair Café Bonn: offene Werkstatt'],
  ])('%s → %s', (title, expected) => {
    expect(workshopPageTitle({ title })).toBe(expected)
  })
})

describe('description', () => {
  const describeIt = (over: Partial<Parameters<typeof workshopDescription>[0]>) =>
    workshopDescription({ title: 'Elektronik & Löten', ...over })

  it('is the intro, and says that it is in Bonn', () => {
    expect(describeIt({ promise: 'Schweißen, sägen und\n Bleche biegen', verbs: 'x' })).toBe(
      'Schweißen, sägen und Bleche biegen. Offene Werkstatt in Bonn.',
    )
  })

  it('does not name Bonn twice', () => {
    const promise = 'Repariere mit uns in Bonn, was andere wegwerfen.'
    expect(describeIt({ promise })).toBe(promise)
    expect(describeIt({ verbs: 'Löten in Bonn' })).toBe('Löten in Bonn.')
  })

  it('makes a sentence of the verbs and the tools when there is no intro', () => {
    expect(describeIt({ verbs: 'Löten, messen, reparieren', summary: 'Lötstationen · Oszilloskope' })).toBe(
      'Löten, messen, reparieren in der offenen Werkstatt in Bonn. Ausstattung: Lötstationen, Oszilloskope.',
    )
  })

  it('has something true to say when the editor wrote nothing', () => {
    expect(describeIt({ promise: ' ', verbs: null })).toBe('Elektronik & Löten: offene Werkstatt in Bonn.')
  })

  it('ends a long intro after a whole sentence', () => {
    const first = 'Schneide Holz und Acryl auf dem großen Laser, z. B. Boxen, Schilder oder Modelle für dein Projekt.'
    const promise = `${first} Hier machst du aus deiner Datei ein echtes Teil, und wir helfen dir gern dabei.`
    expect(describeIt({ promise })).toBe(`${first} Offene Werkstatt in Bonn.`)
  })

  it.each([
    ['one endless sentence', 'Werkstatt '.repeat(30)],
    ['Bonn only at the very end', `${'Werkstatt '.repeat(30)}in Bonn`],
    ['abbreviations only', 'Nimm z. B. Holz '.repeat(20)],
  ])('keeps Bonn within 160 characters: %s', (_, promise) => {
    const text = describeIt({ promise })
    expect(text.length).toBeLessThanOrEqual(160)
    expect(text).toMatch(/\S… Offene Werkstatt in Bonn\.$/)
  })
})

describe('hints for editors', () => {
  it('asks for an intro until it is long enough', () => {
    expect(introHint(undefined)).toMatch(/fehlt/)
    expect(introHint('Löten, messen')).toContain(`13 von mindestens ${MIN_INTRO_CHARS}`)
    expect(introHint(`${'x'.repeat(MIN_INTRO_CHARS - 1)}   `)).not.toBeNull()
    expect(introHint('x'.repeat(MIN_INTRO_CHARS))).toBeNull()
  })

  it('counts what visitors read on the page', () => {
    const words = workshopWords({
      title: 'Zählt nicht',
      promise: 'Vom Brett zum Möbelstück.',
      makes: [{ title: 'Möbel bauen', text: 'Regal, Tisch & Bett' }],
      machines: [{ name: 'CO2-Laser', access: 'free', note: 'max. 3 mm' }],
      safety: [{ text: 'Schutzbrille tragen' }],
      materials: 'Holz',
      cta: { heading: 'Lust?' },
    })
    expect(words).toBe(4 + 2 + 3 + 1 + 3 + 2 + 1 + 1)
  })

  it('asks for more text until the page has enough, also in a form without any rows', () => {
    const materials = (n: number) => Array(n).fill('Holz').join(' ')
    expect(pageTextHint({ makes: 0 as never, machines: null })).toContain(`0 von mindestens ${MIN_PAGE_WORDS}`)
    expect(pageTextHint({ materials: materials(MIN_PAGE_WORDS - 1) })).not.toBeNull()
    expect(pageTextHint({ materials: materials(MIN_PAGE_WORDS) })).toBeNull()
  })
})
