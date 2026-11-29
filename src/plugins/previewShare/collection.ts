import type { CollectionConfig } from 'payload'
import { PREVIEW_COLLECTIONS } from '@/lib/previewToken'

const nobody = () => false

/**
 * Shared preview links (S5.25): one row per link. Written and read only by the
 * endpoints in ./endpoints.ts and by `findByPreviewToken` (both with
 * overrideAccess), never through the generic API: the token is the secret.
 */
export const PreviewShares: CollectionConfig = {
  slug: 'preview-shares',
  labels: { singular: 'Vorschau-Link', plural: 'Vorschau-Links' },
  admin: { hidden: true },
  access: { read: nobody, create: nobody, update: nobody, delete: nobody, readVersions: nobody, unlock: nobody },
  fields: [
    { name: 'token', type: 'text', required: true, unique: true, index: true },
    {
      name: 'docCollection',
      type: 'select',
      required: true,
      options: PREVIEW_COLLECTIONS.map((c) => ({ label: c, value: c })),
    },
    { name: 'docId', type: 'number', required: true, index: true },
    { name: 'expiresAt', type: 'date', required: true },
    { name: 'revokedAt', type: 'date' },
    { name: 'createdBy', type: 'relationship', relationTo: 'users' },
  ],
}
