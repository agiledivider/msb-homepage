import type { Endpoint } from 'payload'
import { isReviewer } from '@/access/roles'
import { payloadsOwn } from './payloadsOwn'

/**
 * POST /api/<collection>/versions/:id — "Diese Version wiederherstellen".
 *
 * Stands in front of Payload's own route and only adds the `draft` flag for
 * people who may not publish, so an old version comes back as a draft beside
 * the live one. Payload reads that flag before its beforeOperation hooks run,
 * so unlike for updates a hook can't set it (hooks/keepLive.ts).
 */
export const restoreAsDraftEndpoint: Endpoint = {
  path: '/versions/:id',
  method: 'post',
  handler: (req) => {
    if (!isReviewer(req.user)) req.query = { ...req.query, draft: 'true' }
    return payloadsOwn(req, restoreAsDraftEndpoint)(req)
  },
}
