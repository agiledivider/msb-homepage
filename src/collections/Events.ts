import { BlocksFeature, lexicalEditor } from '@payloadcms/richtext-lexical'
import type { CollectionConfig } from 'payload'
import { checkPermission } from 'payload-rbac-plugin'
import { publicRead } from '../access/publicRead'
import { PolaroidCard } from '../blocks/PolaroidCard/config'
import { heroPinButton } from '../fields/heroPins'
import { hideFromHeroField } from '../fields/hideFromHero'
import { publishedAtField } from '../fields/publishedAt'
import { slugField } from '../fields/slug'
import { TITLE_MAX, titleField } from '../fields/title'
import { validateSignupUrl } from '../lib/eventSignup'
import { generatePreviewPath } from '../lib/preview'
import { cancellationFields } from './cancellation'
import { ownChangesField, seriesNoteField, skipDeletedDate, trackOwnChanges } from './seriesSchedule'

/** Events. The next upcoming event drives hero face 2; the collection also
 *  feeds the Start "Was läuft" feed and the /events list. */
export const Events: CollectionConfig = {
  slug: 'events',
  labels: { singular: 'Event', plural: 'Events' },
  folders: true,
  admin: {
    group: 'Inhalte',
    useAsTitle: 'title',
    defaultColumns: ['title', 'date', 'category', 'cancelled', '_status'],
    livePreview: { url: ({ data }) => generatePreviewPath({ path: `/events/${data?.slug}` }) },
    preview: (data) => generatePreviewPath({ path: `/events/${data?.slug}` }),
    components: { edit: { beforeDocumentControls: ['/components/HeroPreviewButton#HeroPreviewButton'] } },
  },
  access: {
    read: publicRead, // public frontend; drafts hidden from anonymous callers
    create: checkPermission('events:create'),
    update: checkPermission('events:update'),
    delete: checkPermission('events:delete'),
  },
  versions: { drafts: true },
  // Layout only: rows and labels, no named groups, so the stored shape is unchanged.
  fields: [
    titleField(TITLE_MAX.events),
    {
      name: 'subtitle',
      type: 'text',
      label: 'Untertitel',
      admin: {
        description: 'Kursive Zeile unter dem Titel: auf der Event-Seite, im Startseiten-Karussell und in den Listen.',
      },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'date',
          type: 'date',
          label: 'Datum',
          required: true,
          // Date only — the time of day is derived from `timeLabel` (see lib/eventTime.ts).
          admin: { width: '50%', date: { pickerAppearance: 'dayOnly', displayFormat: 'dd.MM.yyyy' } },
        },
        {
          name: 'endDate',
          type: 'date',
          label: 'Enddatum',
          admin: {
            width: '50%',
            description: 'Nur bei mehrtägigen Events.',
            date: { pickerAppearance: 'dayOnly', displayFormat: 'dd.MM.yyyy' },
          },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'timeLabel',
          type: 'text',
          label: 'Uhrzeit',
          admin: { width: '50%', description: 'Freitext, z. B. „ab 10" oder „18–21".' },
        },
        { name: 'location', type: 'text', label: 'Ort', admin: { width: '50%' }, defaultValue: 'Kennedyallee 18' },
      ],
    },
    ...cancellationFields,
    {
      type: 'row',
      fields: [
        {
          name: 'category',
          type: 'text',
          label: 'Etikett',
          admin: { width: '50%', description: 'Farbiges Etikett in Liste und Kacheln, z. B. „FÜR ALLE · KOSTENLOS".' },
        },
        {
          name: 'tagColor',
          type: 'select',
          label: 'Farbe des Etiketts',
          defaultValue: 'green',
          options: [
            { label: 'Grün', value: 'green' },
            { label: 'Orange', value: 'orange' },
            { label: 'Neutral', value: 'neutral' },
          ],
          admin: { width: '50%' },
        },
      ],
    },
    {
      name: 'membersOnly',
      type: 'checkbox',
      label: 'Nur für Mitglieder',
      defaultValue: false,
      admin: {
        description:
          'Zeigt überall das Zeichen „Nur für Mitglieder" und lädt auf der Startseite zur Mitgliedschaft ein statt zur Teilnahme.',
      },
    },
    // S5.19: the start page invites only the way the event really works.
    {
      type: 'row',
      fields: [
        {
          name: 'free',
          type: 'checkbox',
          label: 'Kostenlos',
          defaultValue: true,
          admin: {
            width: '50%',
            description: 'Aus, wenn die Teilnahme etwas kostet oder jeder selbst einen Beitrag wählt.',
          },
        },
        {
          name: 'signupUrl',
          type: 'text',
          label: 'Anmeldung (Adresse)',
          validate: (value: string | null | undefined) => validateSignupUrl(value),
          admin: {
            width: '50%',
            description:
              'Wenn man sich anmelden oder ein Ticket kaufen muss. Eine Veranstaltung aus unserem Ticketshop (https://tickets.makerspacebonn.de/msb/…/) zeigt ihr Anmeldeformular direkt auf der Event-Seite; jede andere Adresse (z. B. https://teckids.org/…) bekommt einen Knopf dorthin, auch auf der Startseite.',
          },
        },
      ],
    },
    { name: 'image', type: 'upload', relationTo: 'media', label: 'Bild' },
    hideFromHeroField(),
    heroPinButton,
    {
      name: 'series',
      type: 'relationship',
      relationTo: 'series',
      label: 'Reihe',
      index: true,
      admin: { position: 'sidebar', description: 'Nur bei wiederkehrenden Terminen, z. B. Offene Tür.' },
    },
    // S5.38: the day the series planned this date for; a moved date keeps it, so the series doesn't recreate it.
    {
      name: 'seriesSlot',
      type: 'date',
      label: 'Geplanter Tag der Reihe',
      index: true,
      admin: {
        position: 'sidebar',
        readOnly: true,
        date: { pickerAppearance: 'dayOnly', displayFormat: 'dd.MM.yyyy' },
        description: 'Von der Reihe angelegt. Verschieben ist möglich: der Termin entsteht dann nicht neu.',
        condition: (data) => Boolean(data?.seriesSlot),
      },
    },
    ownChangesField,
    {
      name: 'workshops',
      type: 'relationship',
      relationTo: 'workshops',
      hasMany: true,
      label: 'Werkstätten',
      admin: { position: 'sidebar', description: 'Erscheint auf diesen Werkstatt-Seiten.' },
    },
    {
      name: 'description',
      type: 'textarea',
      label: 'Kurzbeschreibung',
      admin: { description: 'Erscheint in Liste und Kacheln und, beim nächsten Event, im Startseiten-Karussell.' },
    },
    seriesNoteField,
    {
      name: 'body',
      type: 'richText',
      label: 'Details',
      admin: {
        description:
          'Der ausführliche Text auf der Seite des Events. Bei einem Termin einer Reihe: leer lassen, dann steht dort der Text der Reihe.',
      },
      // Same editor as blog posts: photos can go in as a Polaroid block.
      editor: lexicalEditor({
        features: ({ defaultFeatures }) => [...defaultFeatures, BlocksFeature({ blocks: [PolaroidCard] })],
      }),
    },
    slugField(),
    publishedAtField(),
    {
      name: 'legacyId',
      type: 'number',
      label: 'Alte Joomla-ID',
      index: true,
      admin: {
        position: 'sidebar',
        readOnly: true,
        description: 'Leitet die alte Joomla-Adresse auf dieses Event um.',
        // Only imported events carry one; nobody sets it by hand.
        condition: (data) => typeof data?.legacyId === 'number',
      },
    },
  ],
  hooks: { beforeChange: [trackOwnChanges], afterDelete: [skipDeletedDate] },
}
