import type { Field } from 'payload'
import { CANCELLED_LABEL } from '../lib/cancellation'

const whenCancelled = (data: { cancelled?: boolean | null }) => data?.cancelled === true

/** Cancelling an event with one switch (S5.34). A copy of a cancelled event takes place. */
export const cancellationFields: Field[] = [
  {
    name: 'cancelled',
    type: 'checkbox',
    label: CANCELLED_LABEL,
    defaultValue: false,
    disableDuplicate: true,
    admin: {
      description:
        'Zeigt überall „Abgesagt" und nimmt Anmeldung und Tickets von der Seite. Deine Texte bleiben, wie sie sind: Haken weg, und alles ist wie vorher.',
      components: { Cell: '/components/admin/CancelledCell#CancelledCell' },
    },
  },
  {
    type: 'row',
    fields: [
      {
        name: 'cancelReason',
        type: 'text',
        label: 'Grund der Absage',
        maxLength: 140,
        disableDuplicate: true,
        admin: {
          width: '50%',
          condition: whenCancelled,
          description:
            'Wenn du magst: ein kurzer Satz, z. B. „Die Heizung ist ausgefallen." Steht auf der Event-Seite und im Kalender-Abo.',
        },
      },
      {
        name: 'replacement',
        type: 'relationship',
        relationTo: 'events',
        label: 'Ersatztermin',
        disableDuplicate: true,
        // The event itself is no replacement for it.
        filterOptions: ({ id }) => (id === undefined ? true : { id: { not_equals: id } }),
        admin: {
          width: '50%',
          // The dates of a series share one title: the drawer lists them with their day.
          appearance: 'drawer',
          condition: whenCancelled,
          description:
            'Wenn es einen gibt: das Event, das stattdessen stattfindet. Verlinkt wird es, sobald es online ist.',
        },
      },
    ],
  },
]
