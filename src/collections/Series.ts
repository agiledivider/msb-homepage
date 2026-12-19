import { BlocksFeature, lexicalEditor } from '@payloadcms/richtext-lexical'
import type { CollectionConfig } from 'payload'
import { checkPermission } from 'payload-rbac-plugin'
import { publicRead } from '../access/publicRead'
import { PolaroidCard } from '../blocks/PolaroidCard/config'
import { slugField } from '../fields/slug'
import { TITLE_MAX, titleField } from '../fields/title'
import { generatePreviewPath } from '../lib/preview'
import { createDatesAfterChange, scheduleField, skippedField } from './seriesSchedule'

/** Where a series lives on the site (S5.32). */
export const seriesPath = (slug: string | null | undefined) => `/events/reihe/${slug ?? ''}`

/**
 * A recurring event series (Reihe), e.g. Offene Tür or Handarbeitstreff (S5.32).
 * Its page at /events/reihe/<slug> describes the series and lists its dates;
 * each date stays its own event and points here through its `series` field.
 */
export const Series: CollectionConfig = {
  slug: 'series',
  labels: { singular: 'Reihe', plural: 'Reihen' },
  admin: {
    group: 'Inhalte',
    useAsTitle: 'title',
    defaultColumns: ['title', 'rhythm', '_status'],
    description:
      'Wiederkehrende Termine (z. B. Offene Tür). Jeder Termin bleibt ein Event und wird dort der Reihe zugeordnet.',
    livePreview: { url: ({ data }) => generatePreviewPath({ path: seriesPath(data?.slug) }) },
    preview: (data) => generatePreviewPath({ path: seriesPath(data?.slug as string | undefined) }),
  },
  access: {
    read: publicRead, // public frontend; drafts hidden from anonymous callers
    create: checkPermission('series:create'),
    update: checkPermission('series:update'),
    delete: checkPermission('series:delete'),
  },
  versions: { drafts: true },
  fields: [
    titleField(TITLE_MAX.events),
    {
      type: 'row',
      fields: [
        {
          name: 'timeLabel',
          type: 'text',
          label: 'Uhrzeit',
          admin: { width: '50%', description: 'Wie bei Events, z. B. „18–21“. Neue Termine übernehmen sie.' },
        },
        {
          name: 'rhythm',
          type: 'text',
          label: 'Rhythmus (Text)',
          admin: {
            width: '50%',
            description:
              'Leer lassen: wird aus der Regel unten geschrieben. Nur ausfüllen, wenn es anders klingen soll, z. B. „meist am 1. Sonntag im Monat“.',
          },
        },
      ],
    },
    scheduleField,
    skippedField,
    {
      type: 'row',
      fields: [
        { name: 'location', type: 'text', label: 'Ort', admin: { width: '50%' }, defaultValue: 'Kennedyallee 18' },
        {
          name: 'membersOnly',
          type: 'checkbox',
          label: 'Nur für Mitglieder',
          defaultValue: false,
          admin: { width: '50%' },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'category',
          type: 'text',
          label: 'Etikett',
          admin: { width: '50%', description: 'Z. B. „FÜR ALLE · KOSTENLOS“.' },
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
    { name: 'image', type: 'upload', relationTo: 'media', label: 'Bild' },
    {
      name: 'workshops',
      type: 'relationship',
      relationTo: 'workshops',
      hasMany: true,
      label: 'Werkstätten',
      admin: { position: 'sidebar', description: 'Die Reihen-Seite verlinkt diese Werkstätten.' },
    },
    {
      name: 'description',
      type: 'textarea',
      label: 'Kurzbeschreibung',
      admin: {
        description: 'Ein, zwei Sätze: was die Reihe ist und für wen. Steht oben auf der Seite und in Suchergebnissen.',
      },
    },
    {
      name: 'body',
      type: 'richText',
      label: 'Text',
      admin: { description: 'Was dich erwartet, was du mitbringen solltest, wie du dazukommst.' },
      editor: lexicalEditor({
        features: ({ defaultFeatures }) => [...defaultFeatures, BlocksFeature({ blocks: [PolaroidCard] })],
      }),
    },
    slugField(),
  ],
  hooks: { afterChange: [createDatesAfterChange] },
}
