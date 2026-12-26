import type { CollectionSlug, Endpoint, PayloadRequest } from 'payload'
import { isReviewer } from '@/access/roles'
import { payloadsOwn } from './payloadsOwn'

/** Only decides about the flag; an unknown version is answered by Payload's own route. */
const isDraftVersion = async (req: PayloadRequest): Promise<boolean> => {
  const { docs } = await req.payload.db.findVersions<{ _status?: unknown }>({
    collection: String(req.routeParams?.collection) as CollectionSlug,
    where: { id: { equals: req.routeParams?.id } },
    limit: 1,
    pagination: false,
    req,
  })
  return docs[0]?.version._status === 'draft'
}

/**
 * POST /api/<collection>/versions/:id — "Diese Version wiederherstellen".
 *
 * Stands in front of Payload's own route and only adds the `draft` flag, so an
 * old version comes back as a draft beside the live one: always for people who
 * may not publish, and for reviewers when the old version is a draft itself.
 * Without the flag Payload would write that draft over the live version and take
 * it offline. Payload's own button sends it, a plain API call may not.
 *
 * Payload reads that flag before its beforeOperation hooks run, so unlike for
 * updates a hook can't set it (hooks/keepLive.ts).
 */
export const restoreAsDraftEndpoint: Endpoint = {
  path: '/versions/:id',
  method: 'post',
  handler: async (req) => {
    if (!isReviewer(req.user) || (await isDraftVersion(req))) req.query = { ...req.query, draft: 'true' }
    return payloadsOwn(req, restoreAsDraftEndpoint)(req)
  },
}
