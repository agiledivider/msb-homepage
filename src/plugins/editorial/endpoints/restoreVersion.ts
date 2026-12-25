import type { Endpoint } from 'payload'
import { isReviewer } from '@/access/roles'

const PATH = '/versions/:id'

/**
 * POST /api/<collection>/versions/:id — "Diese Version wiederherstellen".
 *
 * Stands in front of Payload's own route and only adds the `draft` flag for
 * people who may not publish, so an old version comes back as a draft beside
 * the live one. Payload reads that flag before its beforeOperation hooks run,
 * so unlike for updates a hook can't set it (hooks/keepLive.ts).
 */
export const restoreAsDraftEndpoint: Endpoint = {
  path: PATH,
  method: 'post',
  handler: (req) => {
    if (!isReviewer(req.user)) req.query = { ...req.query, draft: 'true' }
    const slug = String(req.routeParams?.collection)
    const endpoints = req.payload.collections[slug as 'blog'].config.endpoints || []
    const payloadsOwn = endpoints.filter((e) => e.path === PATH && e.method === 'post').at(-1)
    if (!payloadsOwn || payloadsOwn === restoreAsDraftEndpoint) throw new Error(`no restore route for ${slug}`)
    return payloadsOwn.handler(req)
  },
}
