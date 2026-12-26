import type { CollectionSlug, Payload } from 'payload'
import { saveVersion } from 'payload'
import { startServerTimer } from '@/lib/serverTimer'
import type { ScheduledPublication } from '@/payload-types'
import { findSchedule, findVersion, removeSchedule, SCHEDULES, setVersion } from './schedule'

type Content = Record<string, unknown>

/**
 * What the site shows from now on: the approved content, except that a post that
 * was online before keeps its date, and that the entry stays in the folder it is
 * filed in today.
 */
const contentToPublish = (approved: Content, live: Content | undefined, newest: Content): Content => ({
  ...approved,
  _status: 'published',
  publishedAt: live?.publishedAt ?? approved.publishedAt,
  folder: newest.folder,
})

/**
 * Puts one approved version online. The steps are ordered so that a crash
 * between any two is repaired by the next run: the row goes last, and doing the
 * earlier steps twice gives the same result. (Payload has no transactions on
 * SQLite, see docs/runtime-traps.md.)
 */
async function goLive(
  payload: Payload,
  { docCollection: collection, docId: id, version }: ScheduledPublication,
  now: Date,
): Promise<'published' | 'missing'> {
  const target = { collection, id }
  const byId = { collection: collection as CollectionSlug, where: { id: { equals: id } } }
  const [approved, newest, current] = await Promise.all([
    findVersion(payload, target, { id: { equals: version }, 'version.reviewStatus': { equals: 'approved' } }),
    findVersion(payload, target),
    payload.db.findOne<Content & { id: number }>(byId),
  ])
  if (!approved || !newest || !current) return 'missing'

  const live = current._status === 'published' ? current : undefined
  const content = contentToPublish(approved.version, live, newest.version)
  const waitingDraft = newest.id !== approved.id && newest.version._status === 'draft'
  // Older than the waiting draft, so the CMS still sees that one as the newer version.
  const updatedAt = waitingDraft ? approved.version.updatedAt : now.toISOString()
  const published = await payload.db.updateOne({
    collection: byId.collection,
    id,
    data: { ...content, updatedAt },
  })

  if (waitingDraft) await setVersion(payload, target, approved, content)
  else {
    const { config } = payload.collections[collection]
    await saveVersion({ id, collection: config, docWithLocales: published, operation: 'update', payload })
  }
  await removeSchedule(payload, target)
  return 'published'
}

/** Cancelled or planned anew since the list was read? */
const stillPlanned = async (payload: Payload, row: ScheduledPublication): Promise<boolean> => {
  const today = await findSchedule(payload, { collection: row.docCollection, id: row.docId })
  return today?.version === row.version && today.publishAt === row.publishAt
}

const report = async (payload: Payload, row: ScheduledPublication, problem: 'missing' | 'failed') => {
  if (row.problem !== problem) await payload.update({ collection: SCHEDULES, id: row.id, data: { problem } })
}

/**
 * Publishes every approved version whose time has come, each on its own.
 * Returns how many went online. Safe to run again at any time.
 */
export async function publishDue(payload: Payload, now = new Date()): Promise<number> {
  const { docs } = await payload.find({
    collection: SCHEDULES,
    where: { publishAt: { less_than_equal: now.toISOString() } },
    sort: 'publishAt',
    pagination: false,
    depth: 0,
  })
  let published = 0
  for (const row of docs) {
    const entry = { collection: row.docCollection, id: row.docId, version: row.version }
    try {
      // a version that is gone doesn't come back: wait for a new approval
      if (row.problem === 'missing' || !(await stillPlanned(payload, row))) continue
      if ((await goLive(payload, row, now)) === 'published') {
        published++
        payload.logger.info(entry, 'schedule: published')
        continue
      }
      payload.logger.error(entry, 'schedule: the approved version no longer exists, nothing was published')
      await report(payload, row, 'missing')
    } catch (err) {
      payload.logger.error({ err, ...entry }, 'schedule: publishing failed, trying again')
      await report(payload, row, 'failed').catch(() => undefined) // already logged; the row stays as it was
    }
  }
  return published
}

const FIRST_RUN_MS = 5_000
const EVERY_MS = 60_000

/** Soon after the start, so whatever came due while the site was down goes online then. */
export const startPublishDueTimer = (payload: Payload) =>
  startServerTimer(payload, 'publish due', () => publishDue(payload), FIRST_RUN_MS, EVERY_MS)
