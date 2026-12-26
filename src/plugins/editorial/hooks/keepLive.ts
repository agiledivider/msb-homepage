import type {
  CollectionAfterChangeHook,
  CollectionBeforeDeleteHook,
  CollectionBeforeOperationHook,
  CollectionSlug,
  PayloadRequest,
  RequestContext,
  SanitizedCollectionConfig,
  Where,
} from 'payload'
import { APIError } from 'payload'
import { isReviewer } from '@/access/roles'
import { editorsIntent, goesOnlineLater, type Intent, isFolderOnly, type SaveRequest } from '../saveRules'
import { EDITORIAL_SKIP } from '../types'

/**
 * What may not go online now is saved beside the live version, never over it:
 *  - an editor's change to live content, which only a reviewer publishes (S2.10)
 *  - a reviewer's publish with a date ahead, planned for that date (S5.22)
 *
 * Carries out step 1 of saveRules.ts. Payload's own `draft` flag does the work.
 * It is read before any per-document hook runs, so it has to be set in
 * `beforeOperation`; the publish gate (publishGate.ts) then sets the review status.
 */

type Data = Record<string, unknown>
/** The arguments of Payload's update operations this hook reads and changes. */
type UpdateArgs = SaveRequest & {
  id?: number | string
  where?: Where
  sort?: string | string[]
  limit?: number
  overrideAccess?: boolean
  overrideLock?: boolean
  collection: { config: SanitizedCollectionConfig }
}

type HeldMany = { docs: unknown[]; errors: { id: number | string; message: string; isPublic: boolean }[] }

const INTENT = 'editorialIntent'
const HELD_MANY = 'editorialHeldMany'

/** What step 1 decided about this operation, for the hooks that run per document. */
export const intentOf = (collection: Pick<SanitizedCollectionConfig, 'custom'>): Intent | undefined =>
  collection.custom?.[INTENT]

/** What a bulk publish planned instead of putting it online, for its answer (endpoints/updateMany.ts). */
export const heldManyOf = (context: RequestContext): HeldMany | undefined => context[HELD_MANY] as HeldMany | undefined

/**
 * Only filing goes over the live version, everything else beside it. The intent
 * travels on a copy of the collection config that only this one operation uses:
 * `req.context` would be shared with every nested write of the same request. The
 * copy also validates a submitted or planned draft like a publish.
 */
const withIntent = (args: UpdateArgs, intent: Intent): UpdateArgs => {
  const { config } = args.collection
  const validates = intent === 'submit' || intent === 'submitIfLive' || intent === 'schedule'
  return {
    ...args,
    ...(intent !== 'file' && {
      draft: true,
      data: { ...args.data, _status: 'draft' },
      ...{ publishAllLocales: undefined, unpublishAllLocales: undefined, publishSpecificLocale: undefined },
    }),
    collection: {
      ...args.collection,
      config: {
        ...config,
        custom: { ...config.custom, [INTENT]: intent },
        ...(validates && {
          versions: { ...config.versions, drafts: { ...config.versions?.drafts, validate: true } },
        }),
      } as SanitizedCollectionConfig,
    },
  }
}

/** A logged-in person who may not decide what is on the site. */
export const mayNotPublish = (req: PayloadRequest, context: RequestContext): boolean =>
  Boolean(req.user) && !context?.[EDITORIAL_SKIP] && !isReviewer(req.user)

/** The document the site reads, not the newest version, which may be a draft beside it. */
export const findCurrent = (req: PayloadRequest, collection: string, id: number | string) =>
  req.payload.db.findOne<Data & { id: number | string }>({
    collection: collection as CollectionSlug,
    where: { id: { equals: id } },
    req,
  })

const isLive = async (req: PayloadRequest, collection: string, id: number | string): Promise<boolean> =>
  (await findCurrent(req, collection, id))?._status === 'published'

async function editorsUpdate(args: UpdateArgs, id: number | string, req: PayloadRequest): Promise<UpdateArgs> {
  const { slug } = args.collection.config
  // Never on the site: nothing to protect, submitting works through the gate alone.
  if (!(await isLive(req, slug, id))) return args

  const newest = (await req.payload.findByID({
    collection: slug as CollectionSlug,
    id,
    draft: true,
    depth: 0,
    showHiddenFields: true,
    overrideAccess: true,
    req,
  })) as unknown as Data
  const intent = editorsIntent(args, newest)
  return withIntent(intent === 'file' ? { ...args, data: { folder: args.data?.folder } } : args, intent)
}

async function editorsBulkUpdate(args: UpdateArgs, req: PayloadRequest): Promise<UpdateArgs> {
  if (!isFolderOnly(args)) return withIntent(args, editorsIntent(args))

  // Payload writes the live documents of a bulk update, which would push a newer
  // draft out of sight. Those are filed one by one, the rest in bulk as usual.
  const collection = args.collection.config.slug as CollectionSlug
  const { where, sort, limit = 0, overrideAccess, overrideLock } = args
  const find = (query: { where?: Where; sort?: string | string[]; limit: number; draft: boolean }) =>
    req.payload.find({ collection, ...query, pagination: false, depth: 0, overrideAccess, req })
  const targets = await find({ where, sort, limit, draft: false })
  const live = targets.docs.filter((d) => (d as { _status?: unknown })._status === 'published').map((d) => d.id)
  const drafts = await find({
    where: { and: [{ id: { in: live } }, { _status: { equals: 'draft' } }] },
    limit: 0,
    draft: true,
  })
  const pending = new Set(drafts.docs.map((d) => d.id))
  if (pending.size === 0) return withIntent(args, 'file')

  for (const id of pending) {
    await req.payload.update({ collection, id, data: args.data as never, depth: 0, overrideAccess, overrideLock, req })
  }
  const rest = targets.docs.map((d) => d.id).filter((id) => !pending.has(id))
  return withIntent({ ...args, where: { id: { in: rest } } }, 'file')
}

/** A bulk publish can hold entries for now and for later: then the later ones are saved first, by an update of their own. */
async function reviewersPublish(args: UpdateArgs, isCreate: boolean, req: PayloadRequest): Promise<UpdateArgs> {
  const now = new Date()
  const { data = {}, id, sort, limit = 0, overrideAccess, overrideLock } = args
  if (isCreate || data.publishedAt !== undefined) {
    return goesOnlineLater(data, undefined, now) ? withIntent(args, 'schedule') : args
  }

  const collection = args.collection.config.slug as CollectionSlug
  const where = id === undefined ? args.where : { id: { equals: id } }
  const targets = await req.payload.find({
    collection,
    where,
    sort,
    limit,
    draft: true,
    pagination: false,
    depth: 0,
    overrideAccess,
    req,
  })
  const later = targets.docs.filter((d) => goesOnlineLater(data, d as unknown as Data, now)).map((d) => d.id)
  if (later.length === 0) return args
  if (later.length === targets.docs.length) return withIntent(args, 'schedule')

  const held = await req.payload.update({
    collection,
    where: { id: { in: later } },
    data: { ...data } as never,
    depth: 0,
    overrideAccess,
    overrideLock,
    req,
  })
  req.context[HELD_MANY] = held satisfies HeldMany
  const rest = targets.docs.map((d) => d.id).filter((d) => !later.includes(d))
  return { ...args, where: { id: { in: rest } } }
}

/** `canSchedule`: the collection has a publication date. Runs after publishMany.ts has marked a bulk publish. */
export const makeKeepLive =
  (canSchedule: boolean): CollectionBeforeOperationHook =>
  async ({ args, operation, req, context }) => {
    if (context?.[EDITORIAL_SKIP] || !req.user) return args
    const save = args as unknown as UpdateArgs
    const carryOut = async (changed: Promise<UpdateArgs>) => (await changed) as unknown as typeof args

    if (isReviewer(req.user)) {
      const publishes = (operation === 'create' || operation === 'update') && save.data?._status === 'published'
      return canSchedule && publishes ? carryOut(reviewersPublish(save, operation === 'create', req)) : args
    }
    // Too late to set the flag here: Payload has read it already. REST requests
    // get it from the restore endpoint (endpoints/restoreVersion.ts).
    if (operation === 'restoreVersion' && !save.draft) {
      throw new APIError('Nur Reviewer können eine alte Version direkt online stellen.', 403, null, true)
    }
    if (operation !== 'update') return args
    return carryOut(save.id === undefined ? editorsBulkUpdate(save, req) : editorsUpdate(save, save.id, req))
  }

/** Deleting takes content off the site too. */
export const makeKeepLiveOnDelete =
  (): CollectionBeforeDeleteHook =>
  async ({ id, collection, req, context }) => {
    if (!mayNotPublish(req, context) || !(await isLive(req, collection.slug, id))) return
    throw new APIError('Dieser Inhalt ist online. Bitte einen Reviewer, ihn zuerst offline zu nehmen.', 403, null, true)
  }

/** Filing takes effect at once: the draft was saved with the new folder, the live version follows. */
export const makeFileLive =
  (): CollectionAfterChangeHook =>
  async ({ doc, collection, req }) => {
    if (intentOf(collection) !== 'fileBeside') return doc
    const folder = doc.folder && typeof doc.folder === 'object' ? doc.folder.id : doc.folder
    await req.payload.db.updateOne({
      collection: collection.slug as CollectionSlug,
      id: doc.id,
      data: { folder: folder ?? null },
      req,
    })
    return doc
  }
