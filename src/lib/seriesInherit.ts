import type { Event, Series } from '../payload-types'

/**
 * What a date of a series takes over from it (S5.39): every detail below
 * follows the series, except those the date changed itself (its
 * `seriesOverrides`). Pure; relations compare by id.
 */
export const INHERITED = [
  'title',
  'timeLabel',
  'location',
  'category',
  'tagColor',
  'image',
  'description',
  'membersOnly',
  'workshops',
] as const satisfies readonly (keyof Event & keyof Series)[]
export type Inherited = (typeof INHERITED)[number]

export const INHERITED_LABELS: Record<Inherited, string> = {
  title: 'Titel',
  timeLabel: 'Uhrzeit',
  location: 'Ort',
  category: 'Label',
  tagColor: 'Farbe',
  image: 'Bild',
  description: 'Kurzbeschreibung',
  membersOnly: 'Nur für Mitglieder',
  workshops: 'Werkstätten',
}

const idOf = (v: unknown) => (typeof v === 'object' && v !== null && 'id' in v ? (v as { id: unknown }).id : v)

/** One value as compared and as written: ids for relations, sorted ids for lists, nothing for empty. */
export function plain(field: Inherited, value: unknown): unknown {
  if (field === 'workshops') {
    const ids = (Array.isArray(value) ? value : []).map(idOf).filter((x) => x !== null && x !== undefined)
    return [...ids].sort()
  }
  if (field === 'membersOnly') return value === true
  const v = idOf(value)
  return v === undefined || v === '' ? null : v
}

const same = (field: Inherited, a: unknown, b: unknown) =>
  JSON.stringify(plain(field, a)) === JSON.stringify(plain(field, b))

type Values = Partial<Record<Inherited, unknown>>

/** The details in which a date differs from its series. */
export const differences = (date: Values, series: Values): Inherited[] =>
  INHERITED.filter((f) => !same(f, date[f], series[f]))

/** What to write on a date so it follows its series again, leaving its own changes alone. */
export function followSeries(date: Values, series: Values, own: readonly string[]): Values {
  const patch: Values = {}
  for (const f of INHERITED) {
    if (!own.includes(f) && !same(f, date[f], series[f])) patch[f] = plain(f, series[f])
  }
  return patch
}
