import type { CollectionConfig, CollectionSlug, Payload, PayloadRequest, Where } from 'payload'
import { loggedIn } from '@/access/admin'
import type { ScheduledPublication } from '@/payload-types'

/**
 * S5.22: approved versions that wait for their time, one row per entry.
 *
 * A row names exactly the version a reviewer approved. Until its time that
 * version is an approved draft like any other draft: nothing on the public side
 * knows about schedules. publishDue.ts puts it online and deletes the row.
 */

export const SCHEDULES = 'scheduled-publications'

const nobody = () => false

/** Readable for the panel in the form; written only by the review workflow. */
export const scheduledPublications = (collections: string[]): CollectionConfig => ({
  slug: SCHEDULES,
  labels: { singular: 'Geplante Veröffentlichung', plural: 'Geplante Veröffentlichungen' },
  admin: { hidden: true },
  access: { read: loggedIn, create: nobody, update: nobody, delete: nobody },
  indexes: [{ fields: ['docCollection', 'docId'], unique: true }],
  fields: [
    {
      name: 'docCollection',
      type: 'select',
      required: true,
      options: collections.map((c) => ({ label: c, value: c })),
    },
    { name: 'docId', type: 'number', required: true },
    { name: 'version', type: 'number', required: true },
    { name: 'publishAt', type: 'date', required: true, index: true },
    // the entry is online already; until its time the old version stays there
    { name: 'replacesLive', type: 'checkbox', required: true, defaultValue: false },
    // missing: the approved version is gone, somebody has to approve again; failed: tried again every minute
    { name: 'problem', type: 'select', options: ['missing', 'failed'] },
  ],
})

export type ScheduleTarget = { collection: ScheduledPublication['docCollection']; id: number }

const rowOf = ({ collection, id }: ScheduleTarget): Where => ({
  and: [{ docCollection: { equals: collection } }, { docId: { equals: id } }],
})

export const findSchedule = async (
  payload: Payload,
  target: ScheduleTarget,
): Promise<ScheduledPublication | undefined> =>
  (await payload.find({ collection: SCHEDULES, where: rowOf(target), limit: 1, depth: 0 })).docs[0]

export const removeSchedule = (payload: Payload, target: ScheduleTarget) =>
  payload.delete({ collection: SCHEDULES, where: rowOf(target) })

type Version = { id: number; updatedAt: string; version: Record<string, unknown> & { updatedAt: string } }

/** The newest version of an entry that fits, straight from the database: with every field, as it was saved. */
export const findVersion = async (
  payload: Payload,
  { collection, id }: ScheduleTarget,
  where: Record<string, { equals: unknown }> = {},
): Promise<Version | undefined> => {
  const { docs } = await payload.db.findVersions<Version['version']>({
    collection: collection as CollectionSlug,
    where: { and: [{ parent: { equals: id } }, ...Object.entries(where).map(([k, v]) => ({ [k]: v }))] },
    sort: '-updatedAt',
    limit: 1,
    pagination: false,
  })
  return docs[0] as unknown as Version | undefined
}

/** An approved draft: what a schedule may put online, and nothing else. */
export const APPROVED_DRAFT = { 'version._status': { equals: 'draft' }, 'version.reviewStatus': { equals: 'approved' } }

/** Plans the approved version for its own date; replaces an earlier plan. */
export async function saveSchedule(
  payload: Payload,
  target: ScheduleTarget,
  held: Version,
  replacesLive: boolean,
): Promise<void> {
  const data = {
    docCollection: target.collection,
    docId: target.id,
    version: held.id,
    publishAt: String(held.version.publishedAt),
    replacesLive,
    problem: null,
  }
  const existing = await findSchedule(payload, target)
  if (existing) await payload.update({ collection: SCHEDULES, id: existing.id, data })
  else await payload.create({ collection: SCHEDULES, data })
}

/** "Planung aufheben": the approved version is an ordinary draft again. False when nothing was planned. */
export async function cancelSchedule(req: PayloadRequest, target: ScheduleTarget): Promise<boolean> {
  const { payload } = req
  const schedule = await findSchedule(payload, target)
  if (!schedule) return false
  const held = await findVersion(payload, target, { id: { equals: schedule.version }, ...APPROVED_DRAFT })
  // The version first: if the second write fails, the plan is left without an approval and can't go online.
  if (held) await setVersion(payload, target, held, { reviewStatus: 'draft', submittedAt: null, reviewedBy: null })
  await removeSchedule(payload, target)
  return true
}

/** Changes a saved version in place, so its position in the history (and what is newest) stays. */
export const setVersion = (
  payload: Payload,
  { collection }: ScheduleTarget,
  { id, version, ...row }: Version,
  changes: Record<string, unknown>,
) =>
  payload.db.updateVersion({
    collection: collection as CollectionSlug,
    id,
    versionData: { ...row, version: { ...version, ...changes } } as never,
  })

export type PlannedEntry = {
  collection: string
  collectionLabel: string
  id: number
  title: string
  publishAt: string
  replacesLive: boolean
  problem: ScheduledPublication['problem']
}

/** What the start page lists, soonest first. */
export async function loadSchedules(payload: Payload): Promise<PlannedEntry[]> {
  const { docs } = await payload.find({ collection: SCHEDULES, sort: 'publishAt', pagination: false, depth: 0 })
  return Promise.all(
    docs.map(async ({ docCollection: collection, docId: id, version, publishAt, replacesLive, problem }) => {
      const target = { collection, id }
      // the title that goes online, or the newest one when the approved version is gone
      const shown =
        (await findVersion(payload, target, { id: { equals: version } })) ?? (await findVersion(payload, target))
      const label = payload.collections[collection].config.labels.singular
      return {
        collection,
        collectionLabel: typeof label === 'string' ? label : collection,
        id,
        title: String(shown?.version.title || `#${id}`),
        publishAt,
        replacesLive,
        problem,
      }
    }),
  )
}
