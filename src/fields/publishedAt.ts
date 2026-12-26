import type { DateField } from 'payload'

/**
 * When an entry goes online. The editorial plugin gives the date its meaning:
 * an approved version with a date ahead is held back until then
 * (src/plugins/editorial/hooks/holdUntilDate.ts). Shown and entered in German
 * time, whatever the browser's time zone. A copy starts without a date.
 */
export const publishedAtField = (overrides: Pick<DateField, 'hooks'> = {}): DateField => ({
  name: 'publishedAt',
  type: 'date',
  label: 'Veröffentlicht am',
  disableDuplicate: true,
  admin: {
    position: 'sidebar',
    description:
      'Leer: geht nach der Freigabe sofort online. In der Zukunft: geht erst dann online, nach deutscher Zeit. Was schon online ist, behält sein bisheriges Datum.',
    components: {
      Field: '/components/admin/BerlinDateTimeField#BerlinDateTimeField',
      Cell: '/components/admin/BerlinDateTimeCell#BerlinDateTimeCell',
    },
  },
  ...overrides,
})
