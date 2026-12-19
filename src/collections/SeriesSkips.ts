import type { CollectionConfig } from 'payload'
import { checkPermission } from 'payload-rbac-plugin'
import { loggedIn } from '../access/admin'

/**
 * Days a series must not create a date on again (S5.38): written when an
 * editor deletes one of its dates, listed on the series under "Ausgelassene
 * Termine". Deleting an entry lets the series create that date again.
 * Its own small collection rather than a field on the series, so recording a
 * skip never touches (or publishes) the series' own pending draft.
 */
export const SeriesSkips: CollectionConfig = {
  slug: 'series-skips',
  labels: { singular: 'Ausgelassener Termin', plural: 'Ausgelassene Termine' },
  admin: {
    // Reached from its series only, not from the sidebar.
    group: false,
    useAsTitle: 'date',
    defaultColumns: ['date', 'series', 'createdAt'],
  },
  access: {
    read: loggedIn,
    create: checkPermission('series:update'),
    update: checkPermission('series:update'),
    delete: checkPermission('series:update'),
  },
  defaultSort: 'date',
  fields: [
    { name: 'series', type: 'relationship', relationTo: 'series', required: true, index: true, label: 'Reihe' },
    {
      name: 'date',
      type: 'date',
      required: true,
      label: 'Datum',
      admin: { date: { pickerAppearance: 'dayOnly', displayFormat: 'dd.MM.yyyy' } },
    },
  ],
}
