import type { Workshop } from '@/payload-types'
import { MAX_DESCRIPTION, shorten } from './seo'

/** How a workshop page shows up in search results, browser tabs and shared links, and what it needs for that (S10.5). */

const namesBonn = (text: string) => /\bBonn/.test(text)
const tidy = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim()
const asSentence = (text: string) => (/[.!?…]$/.test(text) ? text : `${text}.`)

/** "Holzwerkstatt in Bonn", "3D-Druck: offene Werkstatt in Bonn". */
export function workshopPageTitle({ title }: Pick<Workshop, 'title'>): string {
  const name = tidy(title)
  const kind = /werkstatt/i.test(name) ? name : `${name}: offene Werkstatt`
  return namesBonn(name) ? kind : `${kind} in Bonn`
}

/** Whole sentences shorter than this say too little on their own. */
const MIN_SENTENCES = 60

/** The whole sentences that fit when they say enough, else cut after a word. */
function shortenToSentence(text: string, max: number): string {
  if (text.length <= max) return text
  // A sentence ends after a word of four letters or more: not at "z. B. Holz" or "ca. 3 mm".
  const ends = [...text.slice(0, max).matchAll(/\p{L}{4}[.!?](?=\s+\p{Lu})/gu)].map((m) => m.index + m[0].length)
  const end = ends.at(-1)
  return end && end >= MIN_SENTENCES ? text.slice(0, end) : shorten(text, max)
}

const IN_BONN = 'Offene Werkstatt in Bonn.'

/** What you can do there and that it is in Bonn, from what the editor wrote. */
export function workshopDescription(w: Pick<Workshop, 'title' | 'promise' | 'verbs' | 'summary'>): string {
  const promise = tidy(w.promise)
  if (promise) {
    const alone = shortenToSentence(promise, MAX_DESCRIPTION)
    if (namesBonn(alone)) return alone
    const room = MAX_DESCRIPTION - IN_BONN.length - 2 // the space between, and a full stop
    return `${asSentence(shortenToSentence(promise, room))} ${IN_BONN}`
  }
  const verbs = tidy(w.verbs).replace(/\.$/, '')
  const lead = verbs
    ? asSentence(namesBonn(verbs) ? verbs : `${verbs} in der offenen Werkstatt in Bonn`)
    : asSentence(workshopPageTitle(w))
  const tools = tidy(w.summary).replaceAll(' · ', ', ')
  return shorten(tools ? `${lead} Ausstattung: ${asSentence(tools)}` : lead, MAX_DESCRIPTION)
}

/** From here on the intro says enough for a search result (which shows up to 160 characters). */
export const MIN_INTRO_CHARS = 80
/** From here on the page says more than a list of machines. */
export const MIN_PAGE_WORDS = 100

/** Any text of a form that may be half filled in. */
type Draft = { [K in keyof Workshop]?: Workshop[K] | null }

/** The form holds a list without rows as 0. */
const rows = <T>(list: T[] | null | undefined): T[] => (Array.isArray(list) ? list : [])

/** Words an editor wrote that visitors read on the page itself. */
export function workshopWords(w: Draft): number {
  const texts = [
    w.promise || w.verbs,
    w.facts?.where,
    w.facts?.hours,
    w.facts?.cost,
    ...rows(w.makes).flatMap((m) => [m.title, m.text]),
    ...rows(w.machines).flatMap((m) => [m.name, m.note]),
    ...rows(w.safety).map((s) => s.text),
    w.materials,
    w.contact?.name,
    w.contact?.role,
    w.contact?.note,
    w.cta?.heading,
    w.cta?.text,
  ]
  return texts.join(' ').match(/[\p{L}\p{N}][\p{L}\p{N}'’.,-]*/gu)?.length ?? 0
}

/** For the editor, below the intro; null when it is long enough. */
export function introHint(promise: string | null | undefined): string | null {
  const { length } = tidy(promise)
  if (length >= MIN_INTRO_CHARS) return null
  const why = 'Suchmaschinen zeigen sie unter dem Link; „in Bonn“ ergänzt die Website dort selbst.'
  return length
    ? `Die Einleitung ist noch kurz: ${length} von mindestens ${MIN_INTRO_CHARS} Zeichen. ${why}`
    : `Hier fehlt noch die Einleitung, am besten mindestens ${MIN_INTRO_CHARS} Zeichen. ${why}`
}

/** For the editor, about the page as a whole; null when there is enough to read. */
export function pageTextHint(w: Draft): string | null {
  const words = workshopWords(w)
  if (words >= MIN_PAGE_WORDS) return null
  return `Auf dieser Seite steht noch wenig: ${words} von mindestens ${MIN_PAGE_WORDS} Wörtern. Je mehr hier steht, desto eher finden Suchende die Werkstatt. Am meisten helfen Tätigkeiten mit je einem Satz, dazu Maschinen, Sicherheit und Material.`
}
