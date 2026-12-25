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
import { type KeyLifetime, keyIsValid, keyLifetimeFields, shouldStampLastUsed } from './keyLifetime'
import { makePreviewLinkTool } from './previewLink'
import { makeUploadMediaTool } from './uploadMedia'

/** What Claude may do per collection. No deletes; new media only via `uploadMedia`. */
const writable = { find: true, create: true, update: true }

const INSTRUCTIONS = `MakerSpace Bonn e.V. website CMS. Write content in German unless asked otherwise.
Everything you create or change is saved as a draft and never goes live by itself:
after you're done, tell the editor to open the draft in the CMS, check it and
submit it for review there. You can't publish, approve or delete anything.
Say plainly that the draft is not submitted yet and that they have to do it.
Find existing media first if a post or event should show an image; to add a
new one, use uploadMedia (public https URL or base64 content) and set its ID as
the post's cover or the event's image. Uploaded files are public right away.
Never send a local photo as base64 through the conversation (too large). If you
can run commands, use the skill msb-cms-bilder, which shrinks and uploads it; if
it isn't installed, point to "Hilfe" in the CMS. Otherwise ask the editor to
upload the photo in the CMS under "Medien", "Neu erstellen", and to tell you the
file name; then find it with findMedia (filename or alt) and use its ID.
For an AI-made image pass aiLabel "generated" ("edited" for an AI-changed photo);
the site draws the KI label itself, so never put a label into the file.
For every image pass people: "none" (no recognisable person) or "consent" (the
people shown agreed, for the website by name; parents for children). Ask the
editor if you don't know; never guess.
To check how a post or event looks (homepage hero and its own page), call
previewLink and open the link in a browser; it is valid for 15 minutes.
Keep titles short: at most 70 characters for blog posts and 60 for events
(the start-page hero has no room for more); dates, prices and details go
into the subtitle or the text.
Workshops (Werkstätten) are fixed-template pages: fill their fields, don't invent
facts. Which machines need an Einweisung, contact names, opening times and prices
must come from the editor; leave a field empty rather than guess. Link events and
blog posts to a workshop through their "workshops" field.`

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
    blog: { enabled: writable, description: 'Blog posts of the MakerSpace (Blog).' },
    events: { enabled: writable, description: 'Events: workshops, open evenings, meetups (Termine).' },
    series: {
      enabled: writable,
      description:
        'Recurring event series (Reihen), one page each at /events/reihe/<slug>: rhythm, description, text. Each date stays an event; set its "series" field to link it.',
    },
    pages: { enabled: writable, description: 'Content pages built from blocks, e.g. Verein, Mitmachen.' },
    workshops: {
      enabled: writable,
      description:
        'Workshops (Werkstätten), one page each at /werkzeug/<slug>: promise, quick facts, activities, machines with access, safety, material, contact.',
    },
    media: {
      enabled: { find: true },
      description: 'Images and PDFs; reference them by ID. New files: the uploadMedia tool.',
    },
  },
  mcp: {
    tools: [makeUploadMediaTool(), makePreviewLinkTool()],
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
