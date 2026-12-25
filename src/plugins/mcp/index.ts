import { mcpPlugin } from '@payloadcms/plugin-mcp'
import {
  type CollectionBeforeDeleteHook,
  type CollectionConfig,
  type Config,
  type Field,
  type Plugin,
  UnauthorizedError,
} from 'payload'
import { accessEnded } from '../oidc/accessEnded'
import { makeGuideTool } from './guideTool'
import { GUIDE_FIRST, INSTRUCTIONS } from './instructions'
import { type KeyLifetime, keyIsValid, keyLifetimeFields, shouldStampLastUsed } from './keyLifetime'
import { makePreviewLinkTool } from './previewLink'
import { makeUploadMediaTool } from './uploadMedia'
import { remindOfWorkshops } from './workshopReminder'

/** What Claude may do per collection. No deletes; new media only via `uploadMedia`. */
const writable = { find: true, create: true, update: true }

/**
 * A new key may use every capability configured above (the plugin defaults
 * each checkbox to off, which hands editors an empty key). They can untick any.
 */
const allowByDefault = (field: Field): Field => {
  if (field.type === 'checkbox') return { ...field, defaultValue: true }
  if ((field.type === 'collapsible' || field.type === 'group') && 'fields' in field) {
    return { ...field, fields: field.fields.map(allowByDefault) } as Field
  }
  return field
}

/** German names for the plugin's own key form, which ships in English (S5.44). */
const KEY_TEXTS: Record<string, { label: string; description?: string }> = {
  user: { label: 'Konto', description: 'Der Schlüssel darf dasselbe wie dieses Konto.' },
  label: { label: 'Name', description: 'Woran du den Schlüssel wiedererkennst, z. B. „Claude Laptop“.' },
  description: { label: 'Notiz', description: 'Wofür du ihn benutzt (freiwillig).' },
  find: { label: 'Lesen' },
  create: { label: 'Anlegen' },
  update: { label: 'Ändern' },
  redaktionsLeitfaden: {
    label: 'KI-Leitfaden lesen',
    description: 'Die Regeln des Vereins für Texte, Bilder und Termine. Bitte angehakt lassen.',
  },
  uploadMedia: {
    label: 'Bilder und PDFs hochladen',
    description: 'Hochgeladene Dateien sind sofort öffentlich erreichbar.',
  },
  previewLink: {
    label: 'Vorschau-Link erzeugen',
    description: 'Zeigt einen Entwurf 15 Minuten lang so, wie er live aussehen würde.',
  },
}
const KEY_SECTIONS: Record<string, string> = {
  Blog: 'Blog',
  Events: 'Events',
  Series: 'Reihen',
  Pages: 'Seiten',
  Workshops: 'Werkstätten',
  Media: 'Medien',
  Tools: 'Werkzeuge',
}

const germanKeyField = (field: Field): Field => {
  if (field.type === 'collapsible') {
    const label = typeof field.label === 'string' ? (KEY_SECTIONS[field.label] ?? field.label) : field.label
    const admin = { ...field.admin, description: undefined }
    return { ...field, label, admin, fields: field.fields.map(germanKeyField) } as Field
  }
  if (field.type === 'group') return { ...field, label: false, fields: field.fields.map(germanKeyField) } as Field
  const text = 'name' in field ? KEY_TEXTS[field.name] : undefined
  if (!text) return field
  return { ...field, label: text.label, admin: { ...field.admin, description: text.description } } as Field
}

/**
 * Claude (or any MCP client) works in the CMS with an editor's own rights.
 *
 * Each editor creates a personal key under Verwaltung → KI-Zugänge; a key acts
 * as that user, so Payload access control and RBAC apply unchanged. Writes are
 * forced to drafts by the editorial plugin (`mcpDraftOnly`). Endpoint:
 * `<NEXT_PUBLIC_SERVER_URL>/api/mcp`, header `Authorization: Bearer <key>`.
 */
const basePlugin = mcpPlugin({
  userCollection: 'users',
  collections: {
    blog: {
      enabled: writable,
      description: `Blog posts of the MakerSpace (Blog). ${GUIDE_FIRST}`,
      overrideResponse: remindOfWorkshops('blog'),
    },
    events: {
      enabled: writable,
      description: `Events: workshops, open evenings, meetups (Termine). ${GUIDE_FIRST}`,
      overrideResponse: remindOfWorkshops('events'),
    },
    series: {
      enabled: writable,
      description:
        'Recurring event series (Reihen), one page each at /events/reihe/<slug>: rhythm, description, text. ' +
        `Each date stays an event; set its "series" field to link it. ${GUIDE_FIRST}`,
      overrideResponse: remindOfWorkshops('series'),
    },
    pages: {
      enabled: writable,
      description: `Content pages built from blocks, e.g. Verein, Mitmachen. ${GUIDE_FIRST}`,
    },
    workshops: {
      enabled: writable,
      description:
        'Workshops (Werkstätten), one page each at /werkzeug/<slug>: promise, quick facts, activities, machines ' +
        `with access, safety, material, contact. ${GUIDE_FIRST}`,
    },
    media: {
      enabled: { find: true },
      description: 'Images and PDFs; reference them by ID. New files: the uploadMedia tool.',
    },
  },
  mcp: {
    tools: [makeGuideTool(), makeUploadMediaTool(), makePreviewLinkTool()],
    serverOptions: {
      serverInfo: { name: 'MakerSpace Bonn CMS', version: '1.0.0' },
      instructions: INSTRUCTIONS,
    },
  },
  // The plugin loads the key's user without roles → every RBAC check would
  // fail. Reload it with roles and their permissions, as a session login has.
  overrideAuth: async (req, getDefaultMcpAccessSettings) => {
    const settings = await getDefaultMcpAccessSettings()
    // S2.6: expired keys are refused (counts as a failed attempt), use is stamped.
    const key = settings as unknown as KeyLifetime & { id: number | string }
    const now = new Date()
    if (!keyIsValid(key, now)) throw new UnauthorizedError()
    const user = await req.payload.findByID({
      collection: 'users',
      id: settings.user.id,
      depth: 2,
      overrideAccess: true,
      req,
    })
    // S2.15: no longer in a CMS group in Kanidm. The key works again after a new sign-in.
    if (accessEnded(user)) throw new UnauthorizedError()
    if (shouldStampLastUsed(key, now)) {
      await req.payload.update({
        collection: 'payload-mcp-api-keys' as never,
        id: key.id,
        data: { lastUsedAt: now.toISOString() } as never,
        overrideAccess: true,
        depth: 0,
        req,
      })
    }
    return { ...settings, user: { ...user, collection: 'users', _strategy: 'mcp-api-key' } as never }
  },
  overrideApiKeyCollection: (collection: CollectionConfig): CollectionConfig => ({
    ...collection,
    fields: [...collection.fields.map(allowByDefault).map(germanKeyField), ...keyLifetimeFields],
    labels: { singular: 'KI-Zugang', plural: 'KI-Zugänge' },
    admin: {
      ...collection.admin,
      group: 'Verwaltung',
      defaultColumns: ['label', 'user', 'lastUsedAt', 'expiresAt'],
      description:
        'Persönliche Schlüssel, mit denen Claude in deinem Namen Entwürfe anlegt. Claude kann nichts veröffentlichen.',
    },
  }),
})

/**
 * A key's `user` is NOT NULL but the plugin declares `ON DELETE set null`, so
 * deleting a CMS account that has keys fails in SQLite. Delete the keys first,
 * in the same request (and transaction): someone who leaves loses Claude too.
 */
const deleteKeysOfUser: CollectionBeforeDeleteHook = async ({ id, req }) => {
  await req.payload.delete({
    collection: 'payload-mcp-api-keys' as never,
    where: { user: { equals: id } },
    overrideAccess: true,
    req,
  })
}

export const claudeMcp: Plugin = async (incoming: Config): Promise<Config> => {
  const config = await basePlugin(incoming)
  return {
    ...config,
    collections: config.collections?.map((c) =>
      c.slug === 'users'
        ? { ...c, hooks: { ...c.hooks, beforeDelete: [...(c.hooks?.beforeDelete ?? []), deleteKeysOfUser] } }
        : c,
    ),
  }
}
