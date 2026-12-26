import type { CollectionSlug, Endpoint, PayloadRequest } from 'payload'
import { APIError } from 'payload'
import { isCmsUser } from '@/access/admin'
import { isReviewer } from '@/access/roles'
import { type Decision, seenVersion } from '../hooks/seenVersion'
import { cancelSchedule, type ScheduleTarget } from '../schedule'
import { EDITORIAL_SKIP } from '../types'

type Body = { collection?: string; id?: string | number; action?: string; note?: string; version?: unknown }

/**
 * Does the requesting user have update access to this doc under the collection's
 * own access control (RBAC)? Used to gate `submit` — the write itself runs with
 * `overrideAccess` (to bypass the publish gate + review-field locks), so without
 * this check *any* authenticated user could push *any* doc into review.
 */
async function canUpdate(req: PayloadRequest, slug: CollectionSlug, id: string | number): Promise<boolean> {
  const accessFn = req.payload.collections[slug]?.config.access?.update
  if (!accessFn) return false
  const result = await accessFn({ req, id: id as number, data: {} })
  if (typeof result === 'boolean') return result
  // Query-constraint access → confirm this specific doc satisfies it.
  const found = await req.payload.find({
    collection: slug,
    where: { and: [{ id: { equals: id } }, result] },
    limit: 1,
    depth: 0,
    req,
    overrideAccess: true,
  })
  return found.totalDocs > 0
}

/**
 * POST /api/editorial/transition — drives review-state transitions:
 *   submit          (any editor)  draft/changes_requested → in_review
 *   approve         (reviewer)    → published + approved; with a date ahead: approved and planned
 *   request-changes (reviewer)    → changes_requested + required reason, stays draft
 *   cancel-schedule (reviewer)    → the planned version is an ordinary draft again
 * The two decisions need `version`, the `updatedAt` of what the reviewer saw; if
 * that isn't the newest version any more, nothing changes and the answer is 409.
 * Updates run with EDITORIAL_SKIP so the publish gate doesn't re-route them, except
 * an approval: that is a reviewer's publish like the one from the form.
 */
export const makeTransitionEndpoint = (collections: Set<string>): Endpoint => ({
  path: '/editorial/transition',
  method: 'post',
  handler: async (req: PayloadRequest) => {
    const user = req.user
    // a real CMS account only, not e.g. an MCP key calling REST as itself
    if (!user || !isCmsUser(user)) return Response.json({ error: 'Unauthorized' }, { status: 401 })

    const body: Body = (await req.json?.()) ?? {}
    const { collection, id, action, note, version } = body

    if (!collection || id == null || !action || !collections.has(collection)) {
      return Response.json({ error: 'Bad request' }, { status: 400 })
    }

    const slug = collection as CollectionSlug
    // review fields aren't on the generic (union) collection data type, so cast.
    const update = (data: Record<string, unknown>, draft: boolean, context = {}) =>
      req.payload.update({
        collection: slug,
        id,
        draft,
        data: data as never,
        req,
        overrideAccess: true,
        context: { [EDITORIAL_SKIP]: true, ...context },
      })

    if (action === 'submit') {
      if (!(await canUpdate(req, slug, id))) {
        return Response.json({ error: 'Forbidden' }, { status: 403 })
      }
      await update({ reviewStatus: 'in_review', submittedAt: new Date().toISOString() }, true)
      return Response.json({ ok: true, reviewStatus: 'in_review' })
    }

    if (!isReviewer(user)) {
      return Response.json({ error: 'Forbidden' }, { status: 403 })
    }

    const decide = async (decision: Decision, data: Record<string, unknown>) => {
      if (typeof version !== 'string' || !version) {
        return Response.json(
          { error: 'Es fehlt, welche Version geprüft wurde. Bitte lade die Seite neu.' },
          { status: 400 },
        )
      }
      try {
        const approves = decision === 'approve'
        await update({ ...data, reviewedBy: user.id }, !approves, {
          ...seenVersion(version, decision),
          [EDITORIAL_SKIP]: !approves,
        })
      } catch (e) {
        if (e instanceof APIError && e.status === 409) return Response.json({ error: e.message }, { status: 409 })
        throw e
      }
      return Response.json({ ok: true, reviewStatus: data.reviewStatus })
    }

    if (action === 'approve') {
      return decide('approve', { _status: 'published', reviewStatus: 'approved', reviewNote: '' })
    }

    if (action === 'request-changes') {
      // A rejection always says why: the author has to know what to change.
      const reason = note?.trim()
      if (!reason) return Response.json({ error: 'Bitte einen Grund angeben.' }, { status: 400 })
      return decide('request-changes', { reviewStatus: 'changes_requested', reviewNote: reason })
    }

    if (action === 'cancel-schedule') {
      const cancelled = await cancelSchedule(req, { collection, id: Number(id) } as ScheduleTarget)
      return cancelled
        ? Response.json({ ok: true })
        : Response.json({ error: 'Es ist nichts geplant.' }, { status: 409 })
    }

    return Response.json({ error: 'Unknown action' }, { status: 400 })
  },
})
