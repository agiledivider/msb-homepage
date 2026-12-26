import type {
  CollectionAfterChangeHook,
  CollectionAfterDeleteHook,
  CollectionBeforeChangeHook,
  CollectionBeforeOperationHook,
  CollectionSlug,
  PayloadRequest,
  RequestContext,
} from 'payload'
import { isReviewer } from '@/access/roles'
import { onlyFiled } from '../filing'
import { isAhead, publicationDate } from '../publicationDate'
import {
  APPROVED_DRAFT,
  findSchedule,
  findVersion,
  removeSchedule,
  type ScheduleTarget,
  saveSchedule,
} from '../schedule'
import { EDITORIAL_SKIP } from '../types'
import { asDraft, editorIntent, findCurrent, type UpdateArgs } from './keepLive'

/**
 * S5.22: the publication date decides when an approved version goes online.
 *
 * A reviewer's publish with a date ahead is saved as an approved draft beside
 * whatever is live, and planned for that date (schedule.ts). Whoever publishes
 * without a review (EDITORIAL_SKIP: seeds, a series' own dates) publishes at once.
 */

type Clock = () => Date
type Data = Record<string, unknown>
type HeldMany = { docs: unknown[]; errors: { id: number | string; message: string; isPublic: boolean }[] }

const HELD_MANY = 'editorialHeldMany'

/** What a bulk publish planned instead of putting it online, for its answer (endpoints/updateMany.ts). */
export const heldManyOf = (context: RequestContext): HeldMany | undefined => context[HELD_MANY] as HeldMany | undefined

/**
 * Whether something goes online now or later has to be known before Payload
 * starts saving, like in keepLive.ts. A bulk publish can hold both kinds: then
 * the later ones are saved first, by an update of their own.
 */
async function holdBack(args: UpdateArgs, isCreate: boolean, req: PayloadRequest, now: Date): Promise<UpdateArgs> {
  const { data = {}, id, sort, limit = 0, overrideAccess, overrideLock } = args
  if (isCreate || data.publishedAt !== undefined) {
    return isAhead(data.publishedAt, now) ? asDraft(args, 'schedule') : args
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
  const later = targets.docs.filter((d) => isAhead((d as { publishedAt?: unknown }).publishedAt, now)).map((d) => d.id)
  if (later.length === 0) return args
  if (later.length === targets.docs.length) return asDraft(args, 'schedule')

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

export const makeHoldUntilDate =
  (clock: Clock = () => new Date()): CollectionBeforeOperationHook =>
  async ({ args, operation, req, context }) => {
    if (operation !== 'create' && operation !== 'update') return args
    const save = args as unknown as UpdateArgs
    if (save.data?._status !== 'published' || context?.[EDITORIAL_SKIP] || !isReviewer(req.user)) return args
    return (await holdBack(save, operation === 'create', req, clock())) as unknown as typeof args
  }

/**
 * What is online keeps its date. A date that was still ahead when somebody saved
 * it only said when to go online, also if the approval came later than that; any
 * other date is one a reviewer set on purpose.
 */
export const makeKeepOriginalDate =
  (): CollectionBeforeChangeHook =>
  async ({ data, originalDoc, collection, operation, req, context }) => {
    if (operation !== 'update' || data._status !== 'published' || context?.[EDITORIAL_SKIP]) return data
    const target = { collection: collection.slug, id: originalDoc.id } as ScheduleTarget
    const live = await findCurrent(req, target.collection, target.id)
    if (live?._status !== 'published' || !live.publishedAt) return data

    const date = publicationDate(data, originalDoc)
    if (!date || (await wasAheadWhenSaved(req, target, date))) data.publishedAt = live.publishedAt
    return data
  }

const wasAheadWhenSaved = async (req: PayloadRequest, { collection, id }: ScheduleTarget, date: unknown) => {
  const iso = new Date(date as string).toISOString()
  const { totalDocs } = await req.payload.countVersions({
    collection,
    where: {
      and: [{ parent: { equals: id } }, { 'version.publishedAt': { equals: iso } }, { updatedAt: { less_than: iso } }],
    },
  })
  return totalDocs > 0
}

/** Keeps the plan in step with every save: made, replaced, or gone because something else happened first. */
export const makeTrackSchedule =
  (): CollectionAfterChangeHook =>
  async ({ doc, data, previousDoc, collection, req, context }) => {
    if (context?.[EDITORIAL_SKIP]) return doc
    const { payload } = req
    const target = { collection: collection.slug, id: doc.id } as ScheduleTarget
    const planned = editorIntent(collection) === 'schedule'
    const schedule = await findSchedule(payload, target)
    if (!planned && !schedule) return doc

    const live = (await findCurrent(req, target.collection, target.id))?._status === 'published'
    const publishedNow = data._status === 'published' && !onlyFiled(data as Data, previousDoc)
    const tookOffline = schedule?.replacesLive === true && !live
    if (!planned && (publishedNow || tookOffline)) {
      await removeSchedule(payload, target)
      return doc
    }
    // Also after a mere move to another folder, which saves the approved content as a new version.
    const approved = await findVersion(payload, target, APPROVED_DRAFT)
    if (approved && (planned || approved.id !== schedule?.version)) await saveSchedule(payload, target, approved, live)
    return doc
  }

export const makeForgetSchedule =
  (): CollectionAfterDeleteHook =>
  async ({ id, collection, req }) => {
    await removeSchedule(req.payload, { collection: collection.slug, id } as ScheduleTarget)
  }
