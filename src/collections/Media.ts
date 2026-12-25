import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { CollectionConfig } from 'payload'
import { mediaUsageEndpoint } from '../endpoints/mediaUsage'
import { peopleConsentField } from '../fields/peopleConsent'
import { keepUsedMedia, shareUsageSearch } from '../lib/mediaUsage/keepUsed'

const dirname = path.dirname(fileURLToPath(import.meta.url))

export const Media: CollectionConfig = {
  slug: 'media',
  access: { read: () => true },
  // `filename` leads so its cell (thumbnail preview + name) is the first column.
  labels: { singular: 'Medium', plural: 'Medien' },
  folders: true,
  endpoints: [mediaUsageEndpoint],
  hooks: { beforeOperation: [shareUsageSearch], beforeDelete: [keepUsedMedia] }, // S9.9
  admin: {
    group: 'Inhalte',
    useAsTitle: 'alt',
    defaultColumns: ['filename', 'alt', 'mimeType', 'people', 'aiLabel', 'uploadedByClaude', 'updatedAt'],
  },
  upload: {
    // MEDIA_DIR lets prod point uploads at a mounted volume (standalone builds
    // resolve import.meta paths unpredictably); falls back to public/media in dev.
    staticDir: process.env.MEDIA_DIR || path.resolve(dirname, '../../public/media'),
    imageSizes: [
      { name: 'thumbnail', width: 400 },
      { name: 'card', width: 768 },
      { name: 'hero', width: 1200 },
    ],
    // Show a preview (the 400px size) as the thumbnail in the admin list + cells.
    adminThumbnail: 'thumbnail',
    mimeTypes: ['image/*', 'application/pdf'],
    // S1.9: no GPS position or camera model in any public file. Payload keeps the
    // original byte-for-byte unless some sharp option is set; any constructorOptions
    // (even empty) routes it through sharp, which applies the EXIF orientation and
    // drops EXIF/XMP/IPTC (withMetadata stays off). Guarded by
    // tests/integration/media-metadata.test.ts. Files from before: stripMediaMetadata.
    constructorOptions: {},
  },
  fields: [
    {
      name: 'alt',
      type: 'text',
      label: 'Alternativtext',
      required: true,
      admin: { description: 'Was ist auf dem Bild zu sehen? Für Menschen, die es nicht sehen können.' },
    },
    peopleConsentField(), // S1.10
    {
      // Styleguide "Bilder": AI images carry the KI label. The site draws it over
      // the visible corner of every crop (components/Media.tsx), so the file
      // itself stays clean.
      name: 'aiLabel',
      type: 'select',
      label: 'KI-Kennzeichen',
      defaultValue: 'none',
      options: [
        { label: 'Kein KI-Bild', value: 'none' },
        { label: 'KI · Bild generiert', value: 'generated' },
        { label: 'KI · Bild bearbeitet', value: 'edited' },
      ],
      admin: {
        position: 'sidebar',
        description:
          '„Generiert“: das Bild stammt komplett von einer KI. „Bearbeitet“: ein echtes Foto wurde mit KI verändert. Die Website zeigt das Kennzeichen dann in der Bildecke.',
      },
    },
    {
      // Set once on upload from where the request came from, never from the body,
      // so reviewers can spot what Claude added (docs/CLAUDE-MCP.md).
      name: 'uploadedByClaude',
      type: 'checkbox',
      label: 'Von Claude hochgeladen',
      access: { create: () => false, update: () => false },
      hooks: {
        beforeChange: [
          ({ operation, req, originalDoc }) =>
            operation === 'create' ? (req.payloadAPI as string) === 'MCP' : Boolean(originalDoc?.uploadedByClaude),
        ],
      },
      admin: { position: 'sidebar', readOnly: true },
    },
    {
      name: 'usage', // S9.8; stores nothing
      type: 'ui',
      label: 'Verwendet in',
      admin: {
        disableBulkEdit: true,
        disableListColumn: true,
        components: { Field: '/components/admin/MediaUsage#MediaUsage' },
      },
    },
  ],
}
