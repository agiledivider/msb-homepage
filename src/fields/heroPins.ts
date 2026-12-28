import type { Field, FieldAccess, PayloadRequest, RelationshipFieldSingleValidation, UIField, Where } from 'payload'
import { relationship } from 'payload/shared'
import { isCmsUser } from '../access/admin'
import { PUBLIC_WHERE } from '../access/publicRead'
import { startOfTodayBerlin } from '../lib/eventTime'
import { isAhead } from '../lib/heroPins'

/** The global itself is public; a pin may name something that isn't online yet. */
const cmsOnly: FieldAccess = ({ req }) => isCmsUser(req.user)

/**
 * Only what is live and matches `where`, as a list of ids: the choice list
 * searches the newest versions, where a live post with a newer draft counts as a
 * draft. Under `and`, because the list's drawer replaces a plain `id` condition.
 */
async function liveIds(req: PayloadRequest, collection: 'blog' | 'events', where: Where = {}): Promise<Where> {
  const { docs } = await req.payload.find({
    collection,
    where: { and: [PUBLIC_WHERE, where] },
    depth: 0,
    pagination: false,
    select: {},
  })
  return { and: [{ id: { in: docs.map((d) => d.id) } }] }
}

/**
 * Payload would also check a saved value against `filterOptions`: an event that
 * is over by now would keep the whole page from being saved. A pin that can't
 * take effect does no harm, the carousel ignores it (lib/heroContent.ts).
 */
const acceptExpired: RelationshipFieldSingleValidation = (value, options) =>
  relationship(value, { ...options, filterOptions: undefined })

/** Pins one post and one event in the start-page carousel (S5.47). */
export const heroPinFields: Field[] = [
  {
    type: 'row',
    fields: [
      {
        name: 'pinnedPost',
        type: 'relationship',
        relationTo: 'blog',
        label: 'Angepinnter Beitrag',
        maxDepth: 0,
        access: { read: cmsOnly },
        filterOptions: ({ req }) => liveIds(req, 'blog'),
        validate: acceptExpired,
        admin: {
          width: '50%',
          allowCreate: false,
          sortOptions: '-publishedAt',
          description:
            'Steht statt des neuesten Beitrags im Karussell, auch mit dem Haken „Nicht auf der Startseite zeigen“. Leer: der neueste Beitrag.',
          components: { afterInput: ['/components/admin/HeroPinNotes#PostPinNote'] },
        },
      },
      {
        name: 'pinnedPostUntil',
        type: 'date',
        label: 'Angepinnt bis',
        access: { read: cmsOnly },
        // Unpinned: the next post must not inherit an old end date.
        hooks: { beforeChange: [({ value, siblingData }) => (siblingData.pinnedPost ? value : null)] },
        admin: {
          width: '50%',
          condition: (data) => Boolean(data?.pinnedPost),
          date: { pickerAppearance: 'dayOnly', displayFormat: 'dd.MM.yyyy' },
          description: 'Freiwillig. Dieser Tag zählt noch mit. Leer: bis jemand den Beitrag herausnimmt.',
        },
      },
    ],
  },
  {
    type: 'row',
    fields: [
      {
        name: 'pinnedEvent',
        type: 'relationship',
        relationTo: 'events',
        label: 'Angepinntes Event',
        maxDepth: 0,
        access: { read: cmsOnly },
        filterOptions: ({ req }) => liveIds(req, 'events', isAhead(startOfTodayBerlin().toISOString())),
        validate: acceptExpired,
        admin: {
          width: '50%',
          allowCreate: false,
          // The dates of a series share one title: the drawer lists them with their day.
          appearance: 'drawer',
          description:
            'Steht statt des nächsten Events im Karussell, auch mit dem Haken „Nicht im Startseiten-Hero zeigen“. Ist es vorbei, rückt von selbst das nächste nach.',
          components: { afterInput: ['/components/admin/HeroPinNotes#EventPinNote'] },
        },
      },
    ],
  },
]

/** The same pins, set from the post or the event itself; stores nothing of its own. */
export const heroPinButton: UIField = {
  name: 'heroPin',
  type: 'ui',
  admin: {
    position: 'sidebar',
    disableListColumn: true,
    components: { Field: '/components/admin/HeroPinButton#HeroPinButton' },
  },
}
