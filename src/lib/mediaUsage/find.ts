import type { Field, GlobalSlug, Payload, SanitizedCollectionConfig, SanitizedConfig } from 'payload'
import type { Media } from '@/payload-types'
import { type Medium, usesMedium } from './uses'

/**
 * - `live`: visitors see it, and the newest version has it too
 * - `liveOnly`: visitors still see it, but the newest draft no longer has it
 * - `draftOnly`: the entry is online, but only its newest draft has it
 * - `offline`: the entry itself is a draft
 */
export type UsageState = 'live' | 'liveOnly' | 'draftOnly' | 'offline'

/** One entry that uses a medium; without `id` it is a setting (global). */
export type MediaUsage = {
  slug: string
  id?: number | string
  kind: string
  title: string
  date?: string
  state: UsageState
}

type Doc = Record<string, unknown> & { id: number | string }

const isOnline = (doc: object) => (doc as { _status?: unknown })._status !== 'draft'

/** `stored` is the row visitors get once it is published; `newest` is what the CMS form shows. */
function usageState(fields: Field[], stored: object, newest: object, medium: Medium): UsageState | null {
  const inNewest = usesMedium(fields, newest, medium)
  if (!isOnline(stored)) return inNewest ? 'offline' : null
  const inLive = usesMedium(fields, stored, medium)
  if (inLive) return inNewest ? 'live' : 'liveOnly'
  return inNewest ? 'draftOnly' : null
}

const text = (label: unknown, fallback: string) => (typeof label === 'string' && label.trim() ? label : fallback)

/** Everything people edit. Left out: Payload's own tables and the ones hidden from everybody (counters, share links). */
export const searchedCollections = (config: SanitizedConfig): SanitizedCollectionConfig[] =>
  config.collections.filter((c) => !c.slug.startsWith('payload-') && c.admin.hidden !== true)

async function inCollection(payload: Payload, collection: SanitizedCollectionConfig, medium: Medium) {
  const all = async (draft: boolean) => {
    const { docs } = await payload.find({
      collection: collection.slug,
      draft,
      depth: 0,
      pagination: false,
      showHiddenFields: true,
      overrideAccess: true,
    })
    return docs as unknown as Doc[]
  }
  const stored = await all(false)
  const newest = new Map(collection.versions?.drafts ? (await all(true)).map((doc) => [doc.id, doc]) : [])
  return stored.flatMap((doc): MediaUsage[] => {
    if (collection.slug === 'media' && String(doc.id) === String(medium.id)) return []
    const shown = newest.get(doc.id) ?? doc
    const state = usageState(collection.fields, doc, shown, medium)
    if (!state) return []
    return [
      {
        slug: collection.slug,
        id: doc.id,
        kind: text(collection.labels.singular, collection.slug),
        title: text(shown[collection.admin.useAsTitle ?? 'id'], 'Ohne Titel'),
        ...(typeof shown.date === 'string' ? { date: shown.date } : {}),
        state,
      },
    ]
  })
}

async function inGlobal(payload: Payload, global: SanitizedConfig['globals'][number], medium: Medium) {
  const read = (draft: boolean) =>
    payload.findGlobal({
      slug: global.slug as GlobalSlug,
      draft,
      depth: 0,
      showHiddenFields: true,
      overrideAccess: true,
    })
  const stored = await read(false)
  const newest = global.versions?.drafts ? await read(true) : stored
  const state = usageState(global.fields, stored, newest, medium)
  return state ? [{ slug: global.slug, kind: 'Einstellung', title: text(global.label, global.slug), state }] : []
}

/**
 * Every entry and setting that uses a medium, live or in its newest draft
 * (S9.8). The places come from the Payload config, so new fields and blocks are
 * covered. Reads with full access: the answer has to be complete, and callers
 * showing it to someone pass it through `readableUsages`.
 */
export async function findMediaUsages(
  payload: Payload,
  media: Pick<Media, 'id' | 'filename' | 'sizes'>,
): Promise<MediaUsage[]> {
  const files = [media.filename, ...Object.values(media.sizes ?? {}).map((size) => size?.filename)]
  const medium: Medium = { id: media.id, files: files.filter((name) => typeof name === 'string') }
  const found = await Promise.all([
    ...searchedCollections(payload.config).map((c) => inCollection(payload, c, medium)),
    ...payload.config.globals.map((g) => inGlobal(payload, g, medium)),
  ])
  return found.flat()
}
