import type { CollectionAfterChangeHook, CollectionAfterDeleteHook, CollectionBeforeChangeHook, Field } from 'payload'
import {
  generateDatesFor,
  liveSeriesById,
  recordSkip,
  relationId,
  SERIES_SYNC,
  SKIP_SERIES_DATES,
  syncSeriesDates,
} from '../lib/seriesDates'
import { differences, INHERITED, INHERITED_LABELS } from '../lib/seriesInherit'
import { asDay, NTHS, WEEKDAYS } from '../lib/seriesSchedule'
import type { Event, Series } from '../payload-types'

/** Series fields and hooks for creating dates by rule (S5.38). */

type Sibling = { kind?: string | null }
const kindIs =
  (...kinds: string[]) =>
  (_: unknown, sibling: Sibling) =>
    kinds.includes(sibling?.kind ?? 'none')
const ruleSet = (_: unknown, sibling: Sibling) => (sibling?.kind ?? 'none') !== 'none'
const requiredFor =
  (kinds: string[], message: string) =>
  (value: unknown, { siblingData }: { siblingData: Sibling }) =>
    kinds.includes(siblingData?.kind ?? 'none') && (value === null || value === undefined || value === '')
      ? message
      : true
const DAY_ONLY = { pickerAppearance: 'dayOnly', displayFormat: 'dd.MM.yyyy' } as const

export const scheduleField: Field = {
  name: 'schedule',
  type: 'group',
  label: 'Termine automatisch anlegen',
  admin: {
    description:
      'Mit einer Regel legt die Reihe ihre Termine für die nächsten 3 Monate selbst an, sobald sie veröffentlicht ist. Feiertage werden nicht übersprungen: dafür eine Pause eintragen oder den Termin löschen.',
  },
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'kind',
          type: 'select',
          label: 'Regel',
          defaultValue: 'none',
          options: [
            { value: 'none', label: 'Keine (Termine von Hand)' },
            { value: 'weekly', label: 'Jede Woche' },
            { value: 'everyNWeeks', label: 'Alle paar Wochen' },
            { value: 'nthWeekday', label: 'Am n-ten Wochentag im Monat' },
            { value: 'dayOfMonth', label: 'Am selben Tag im Monat' },
          ],
          admin: { width: '50%' },
        },
        {
          name: 'startDate',
          type: 'date',
          label: 'Ab',
          validate: requiredFor(['everyNWeeks'], 'Bei „Alle paar Wochen“ bitte den ersten Termin angeben.'),
          admin: {
            width: '50%',
            condition: ruleSet,
            date: DAY_ONLY,
            description: 'Erster Termin. Bei „Alle paar Wochen“ nötig, sonst optional.',
          },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'nth',
          type: 'select',
          label: 'Welcher',
          options: NTHS.map((n) => ({ value: String(n), label: n === -1 ? 'Letzter' : `${n}.` })),
          validate: requiredFor(['nthWeekday'], 'Bitte wählen, der wievielte Wochentag.'),
          admin: { width: '33%', condition: kindIs('nthWeekday') },
        },
        {
          name: 'weekday',
          type: 'select',
          label: 'Wochentag',
          options: WEEKDAYS.map((label, i) => ({ value: String(i + 1), label })),
          validate: requiredFor(['weekly', 'nthWeekday'], 'Bitte einen Wochentag wählen.'),
          admin: { width: '33%', condition: kindIs('weekly', 'nthWeekday') },
        },
        {
          name: 'interval',
          type: 'number',
          label: 'Alle … Wochen',
          min: 2,
          max: 8,
          defaultValue: 2,
          validate: requiredFor(['everyNWeeks'], 'Bitte angeben, alle wie viele Wochen.'),
          admin: { width: '33%', condition: kindIs('everyNWeeks') },
        },
        {
          name: 'dayOfMonth',
          type: 'number',
          label: 'Tag im Monat',
          min: 1,
          max: 31,
          validate: requiredFor(['dayOfMonth'], 'Bitte den Tag im Monat angeben.'),
          admin: {
            width: '33%',
            condition: kindIs('dayOfMonth'),
            description: 'Monate ohne diesen Tag (z. B. 31.) haben keinen Termin.',
          },
        },
      ],
    },
    {
      name: 'extraDates',
      type: 'array',
      label: 'Zusätzliche Termine',
      labels: { singular: 'Termin', plural: 'Termine' },
      admin: { condition: ruleSet, description: 'Termine außerhalb der Regel, z. B. ein Sondertermin.' },
      fields: [{ name: 'date', type: 'date', label: 'Datum', required: true, admin: { date: DAY_ONLY } }],
    },
    {
      name: 'pauses',
      type: 'array',
      label: 'Pausen',
      labels: { singular: 'Pause', plural: 'Pausen' },
      admin: { condition: ruleSet, description: 'In diesen Zeiträumen (einschließlich) entstehen keine Termine.' },
      fields: [
        {
          type: 'row',
          fields: [
            { name: 'from', type: 'date', label: 'Von', required: true, admin: { width: '50%', date: DAY_ONLY } },
            { name: 'to', type: 'date', label: 'Bis', required: true, admin: { width: '50%', date: DAY_ONLY } },
          ],
        },
      ],
    },
  ],
}

export const skippedField: Field = {
  name: 'skipped',
  type: 'join',
  collection: 'series-skips',
  on: 'series',
  label: 'Ausgelassene Termine',
  admin: {
    description:
      'Termine, die jemand gelöscht hat: die Reihe legt sie nicht wieder an. Einen Eintrag löschen, damit der Termin wieder entsteht.',
    defaultColumns: ['date', 'createdAt'],
  },
}

/** A live series with a rule creates its missing dates right away when saved. */
export const createDatesAfterChange: CollectionAfterChangeHook<Series> = async ({ doc, req, context }) => {
  if (context[SKIP_SERIES_DATES]) return doc
  await syncSeriesDates(req.payload, doc, { req })
  await generateDatesFor(req.payload, doc, { req })
  return doc
}

/**
 * Remembers which details a person changed on a date of a series (S5.39):
 * those differ from the live series and stay when the series changes. A
 * detail set back to the series' value follows it again. Writes by the
 * series itself (SERIES_SYNC) don't count.
 */
export const trackOwnChanges: CollectionBeforeChangeHook<Event> = async ({ data, originalDoc, req, context }) => {
  if (context[SERIES_SYNC]) return data
  const seriesId = relationId('series' in data ? data.series : originalDoc?.series)
  if (seriesId === undefined) return { ...data, seriesOverrides: [] }
  const series = await liveSeriesById(req.payload, seriesId, req)
  // No live series to compare with (yet): keep what was recorded.
  if (!series) return data
  return { ...data, seriesOverrides: differences({ ...originalDoc, ...data }, series) }
}

/** Deleting a date of a series means "skip this day" (S5.38). */
export const skipDeletedDate: CollectionAfterDeleteHook<Event> = async ({ doc, req }) => {
  const series = relationId(doc.series)
  const day = asDay(doc.seriesSlot) ?? asDay(doc.date)
  if (series === undefined || !day) return
  // The series may be gone too (deleted together); then there is nothing to skip.
  const exists = await req.payload.count({ collection: 'series', where: { id: { equals: series } }, req })
  if (exists.totalDocs) await recordSkip(req.payload, { series, day, req })
}

/** The record of a date's own changes, shown in its sidebar (S5.39). */
export const ownChangesField: Field = {
  name: 'seriesOverrides',
  type: 'select',
  hasMany: true,
  label: 'Weicht von der Reihe ab',
  options: INHERITED.map((value) => ({ value, label: INHERITED_LABELS[value] })),
  admin: {
    position: 'sidebar',
    readOnly: true,
    description:
      'Diese Angaben hat der Termin selbst geändert; sie bleiben, wenn sich die Reihe ändert. Alles andere übernimmt er von der Reihe. Leer: wie die Reihe.',
    condition: (data) => Boolean(data?.series),
  },
}

/** A short note for this one date (S5.39), shown above the text on its page. */
export const seriesNoteField: Field = {
  name: 'seriesNote',
  type: 'textarea',
  label: 'Notiz für diesen Termin',
  admin: {
    description:
      'Was an diesem Termin besonders ist, z. B. „Heute: Weihnachtsdeko löten“. Steht als Kasten über dem Text.',
    condition: (data) => Boolean(data?.series),
  },
}
