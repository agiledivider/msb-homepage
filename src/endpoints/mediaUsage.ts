import type { Endpoint } from 'payload'
import { isCmsUser } from '@/access/admin'
import { findMediaUsages, type MediaUsage } from '@/lib/mediaUsage/find'
import { readableUsages } from '@/lib/mediaUsage/readable'

/** `hidden`: how many more entries use it that this user may not read. */
export type MediaUsageAnswer = { usages: MediaUsage[]; hidden: number }

/** GET /api/media/:id/usages (S9.8): CMS accounts only, because the answer names drafts. */
export const mediaUsageEndpoint: Omit<Endpoint, 'root'> = {
  path: '/:id/usages',
  method: 'get',
  handler: async (req) => {
    if (!isCmsUser(req.user)) return Response.json({ error: 'Nicht angemeldet' }, { status: 401 })
    const media = await req.payload.findByID({
      collection: 'media',
      id: String(req.routeParams?.id),
      depth: 0,
      disableErrors: true,
      overrideAccess: false,
      user: req.user,
      req,
    })
    if (!media) return Response.json({ error: 'Nicht gefunden' }, { status: 404 })
    const all = await findMediaUsages(req.payload, media)
    const usages = await readableUsages(req, all)
    const answer: MediaUsageAnswer = { usages, hidden: all.length - usages.length }
    return Response.json(answer, { headers: { 'Cache-Control': 'no-store' } })
  },
}
