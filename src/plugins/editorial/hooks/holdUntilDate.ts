import type {
  CollectionAfterChangeHook,
  CollectionAfterDeleteHook,
  CollectionBeforeChangeHook,
  PayloadRequest,
} from 'payload'
import { onlyFiled } from '../filing'
import { publicationDate } from '../publicationDate'
import {
  APPROVED_DRAFT,
  findSchedule,
  findVersion,
  removeSchedule,
  type ScheduleTarget,
  saveSchedule,
} from '../schedule'
import { EDITORIAL_SKIP } from '../types'
import { findCurrent, intentOf } from './keepLive'

/**
 * S5.22: the publication date decides when an approved version goes online.
 *
 * A reviewer's publish with a date ahead has been saved as an approved draft
 * beside whatever is live (keepLive.ts); here it is planned for that date
 * (schedule.ts). Whoever publishes without a review (EDITORIAL_SKIP: seeds, a
 * series' own dates) publishes at once.
 */

type Data = Record<string, unknown>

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
    const planned = intentOf(collection) === 'schedule'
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
