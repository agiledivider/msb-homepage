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
import { onlyFiled } from '../filing'
import { EDITORIAL_SKIP } from '../types'

/**
 * S2.10: live content only leaves the site through a reviewer.
 *
 * Whatever a non-reviewer sends for a live document is saved with Payload's own
 * `draft` flag, as a new version beside the live one. That flag is read before
 * any per-document hook runs, so it has to be set in `beforeOperation`; the
 * publish gate (publishGate.ts) then decides what the draft's review status is.
 */

/**
 * What an editor's update of live content means, for the hooks that run per
 * document:
 *  - submit          "Zur Prüfung einreichen"
 *  - submitIfLive    a plain API write without a status: submits, unless an
 *                    unsubmitted draft is already waiting
 *  - draft           keep the change as a draft
 *  - unpublish       refused
 *  - file            only moved to another folder: takes effect live
 *  - fileBeside      the same with a newer draft waiting: both versions move
 * And one a reviewer's save can mean, for new content too:
 *  - schedule        approved, goes online at its date (holdUntilDate.ts)
 */
export type EditorIntent = 'submit' | 'submitIfLive' | 'draft' | 'unpublish' | 'file' | 'fileBeside' | 'schedule'

type Data = Record<string, unknown>
/** The arguments of Payload's update operations this hook reads and changes. */
export type UpdateArgs = {
  id?: number | string
  where?: Where
  sort?: string | string[]
  limit?: number
  data?: Data
  draft?: boolean
  overrideAccess?: boolean
  overrideLock?: boolean
  unpublishAllLocales?: boolean
  collection: { config: SanitizedCollectionConfig }
}

const INTENT = 'editorIntent'

/** Set for an editor's update of live content and for a planned publication, undefined for every other write. */
export const editorIntent = (collection: Pick<SanitizedCollectionConfig, 'custom'>): EditorIntent | undefined =>
  collection.custom?.[INTENT]

/**
 * The intent travels on a copy of the collection config that only this one
 * operation uses. `req.context` would be shared with every nested write of the
 * same request. The copy also validates a submitted or planned draft like a publish.
 */
const withIntent = (args: UpdateArgs, intent: EditorIntent): UpdateArgs => {
  const { config } = args.collection
  const submits = intent === 'submit' || intent === 'submitIfLive' || intent === 'schedule'
  return {
    ...args,
    collection: {
      ...args.collection,
      config: {
        ...config,
        custom: { ...config.custom, [INTENT]: intent },
        ...(submits && {
          versions: { ...config.versions, drafts: { ...config.versions?.drafts, validate: true } },
        }),
      } as SanitizedCollectionConfig,
    },
  }
}

/** Save beside the live version, never over it. */
export const asDraft = (args: UpdateArgs, intent: EditorIntent): UpdateArgs => ({
  ...withIntent(args, intent),
  draft: true,
  data: { ...args.data, _status: 'draft' },
  ...{ publishAllLocales: undefined, unpublishAllLocales: undefined, publishSpecificLocale: undefined },
})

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

const isFolderOnly = ({ data, draft }: UpdateArgs): boolean =>
  !draft && data !== undefined && Object.keys(data).length === 1 && 'folder' in data

const intentOf = ({ data = {}, draft, unpublishAllLocales }: UpdateArgs): EditorIntent => {
  if (data._status === 'published') return 'submit'
  if ((!draft || unpublishAllLocales) && data._status === 'draft' && Object.keys(data).length === 1) return 'unpublish'
  return draft || data._status === 'draft' ? 'draft' : 'submitIfLive'
}

async function updateOne(args: UpdateArgs, id: number | string, req: PayloadRequest): Promise<UpdateArgs> {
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
  if (!args.draft && args.data && onlyFiled(args.data, newest)) {
    return withIntent({ ...args, data: { folder: args.data.folder } }, 'file')
  }
  if (isFolderOnly(args)) return asDraft(args, 'fileBeside')
  return asDraft(args, intentOf(args))
}

async function updateMany(args: UpdateArgs, req: PayloadRequest): Promise<UpdateArgs> {
  if (!isFolderOnly(args)) return asDraft(args, intentOf(args))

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

export const makeKeepLive =
  (): CollectionBeforeOperationHook =>
  async ({ args, operation, req, context }) => {
    if (!mayNotPublish(req, context)) return args
    // Too late to set the flag here: Payload has read it already. REST requests
    // get it from the restore endpoint (endpoints/restoreVersion.ts).
    if (operation === 'restoreVersion' && !(args as { draft?: boolean }).draft) {
      throw new APIError('Nur Reviewer können eine alte Version direkt online stellen.', 403, null, true)
    }
    if (operation !== 'update') return args
    const update = args as unknown as UpdateArgs
    const changed = update.id === undefined ? updateMany(update, req) : updateOne(update, update.id, req)
    return (await changed) as unknown as typeof args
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
    if (editorIntent(collection) !== 'fileBeside') return doc
    const folder = doc.folder && typeof doc.folder === 'object' ? doc.folder.id : doc.folder
    await req.payload.db.updateOne({
      collection: collection.slug as CollectionSlug,
      id: doc.id,
      data: { folder: folder ?? null },
      req,
    })
    return doc
  }
