import type { Endpoint } from 'payload'
import { LEFT_OUT_REASONS, type LeftOut, leftOutOf } from '../hooks/publishMany'
import { payloadsOwn } from './payloadsOwn'

type BulkAnswer = { docs: unknown[]; errors: { id: number | string; message: string }[]; message: string }

/** "Abgelehnt: „A“, „B“. Noch nicht eingereicht: „C“. …" */
const explain = (leftOut: LeftOut[]): string => {
  const groups = LEFT_OUT_REASONS.map((reason) => ({
    reason,
    titles: leftOut.filter((e) => e.reason === reason).map((e) => `„${e.title}“`),
  })).filter((g) => g.titles.length > 0)
  const sentences = groups.map((g) => `${g.reason}: ${g.titles.join(', ')}.`)
  return [...sentences, 'Du kannst jeden Eintrag öffnen und dort veröffentlichen.'].join(' ')
}

/**
 * PATCH /api/<collection>?where=… — the list view's bulk update.
 *
 * Stands in front of Payload's own route and only rewords the answer when a bulk
 * publish left entries out (hooks/publishMany.ts): one text grouped by reason
 * instead of one error per entry. The list shows `errors` as one toast each when
 * nothing was published and otherwise below `message`; the bulk edit form shows
 * `message` alone.
 */
export const updateManyEndpoint: Endpoint = {
  path: '/',
  method: 'patch',
  handler: async (req) => {
    const res = await payloadsOwn(req, updateManyEndpoint)(req)
    const leftOut = leftOutOf(req.context)
    if (leftOut.length === 0) return res

    const answer = (await res.json()) as BulkAnswer
    const { docs, errors } = answer
    const headline = `${errors.length} von ${docs.length + errors.length} Einträgen nicht veröffentlicht.`
    const reasons = explain(leftOut)
    const fromEditForm = Object.keys(req.data ?? {}).some((field) => field !== '_status')
    const ids = new Set(leftOut.map((e) => e.id))
    const body = {
      ...answer,
      message: fromEditForm ? `${headline} ${reasons}` : headline,
      errors: [
        { message: docs.length > 0 ? reasons : `${headline} ${reasons}`, isPublic: true },
        ...errors.filter((e) => !ids.has(e.id)),
      ],
    }
    return Response.json(body, { status: res.status, headers: res.headers })
  },
}
