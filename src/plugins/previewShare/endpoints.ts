import type { Endpoint, PayloadRequest } from 'payload'
import { z } from 'zod'
import { isCmsUser } from '@/access/admin'
import { serverURL } from '@/lib/preview'
import { CreateShareBody, newShareToken, previewUrl, shareExpiry } from '@/lib/previewShare'
import { PREVIEW_COLLECTIONS, type PreviewCollection } from '@/lib/previewToken'

/**
 * Shared preview links for editors (S5.25), behind the CMS gate:
 *   POST /api/preview-share/create  { collection, id, lifetime } → the new link
 *   GET  /api/preview-share/list?collection=&id=                → its active links
 *   POST /api/preview-share/revoke  { id }                      → withdraws one
 * Only real CMS accounts, and only for documents they may read themselves.
 */

export type ShareDeps = { now: () => Date; baseUrl: string }
const realDeps: ShareDeps = { now: () => new Date(), baseUrl: serverURL }

export type ActiveShare = { id: number; url: string; expiresAt: string; createdAt: string; createdBy: string | null }

const json = (body: unknown, status = 200) => Response.json(body, { status })

/** Does this user's own access let them read the document? */
async function canRead(req: PayloadRequest, collection: PreviewCollection, id: number): Promise<boolean> {
  try {
    await req.payload.findByID({ collection, id, draft: true, depth: 0, overrideAccess: false, user: req.user, req })
    return true
  } catch {
    return false
  }
}

const readBody = async (req: PayloadRequest): Promise<unknown> => {
  try {
    return (await req.json?.()) ?? {}
  } catch {
    return {}
  }
}

export const createShareHandler =
  (deps: ShareDeps = realDeps) =>
  async (req: PayloadRequest): Promise<Response> => {
    if (!isCmsUser(req.user)) return json({ error: 'Nicht angemeldet' }, 401)
    const parsed = CreateShareBody.safeParse(await readBody(req))
    if (!parsed.success) return json({ error: 'Ungültige Anfrage' }, 400)
    const { collection, id, lifetime } = parsed.data
    if (!(await canRead(req, collection, id))) return json({ error: 'Nicht gefunden' }, 404)

    const token = newShareToken()
    const expiresAt = shareExpiry(lifetime, deps.now())
    const row = await req.payload.create({
      collection: 'preview-shares',
      data: {
        token,
        docCollection: collection,
        docId: id,
        expiresAt: expiresAt.toISOString(),
        createdBy: req.user?.id as number,
      },
      overrideAccess: true,
      req,
    })
    return json({ id: row.id, url: previewUrl(deps.baseUrl, token), expiresAt: expiresAt.toISOString() }, 201)
  }

const ListQuery = z.object({ collection: z.enum(PREVIEW_COLLECTIONS), id: z.coerce.number().int().positive() })

export const listSharesHandler =
  (deps: ShareDeps = realDeps) =>
  async (req: PayloadRequest): Promise<Response> => {
    if (!isCmsUser(req.user)) return json({ error: 'Nicht angemeldet' }, 401)
    const parsed = ListQuery.safeParse(req.query ?? {})
    if (!parsed.success) return json({ error: 'Ungültige Anfrage' }, 400)
    const { collection, id } = parsed.data
    if (!(await canRead(req, collection, id))) return json({ error: 'Nicht gefunden' }, 404)

    const found = await req.payload.find({
      collection: 'preview-shares',
      where: {
        and: [
          { docCollection: { equals: collection } },
          { docId: { equals: id } },
          { revokedAt: { exists: false } },
          { expiresAt: { greater_than: deps.now().toISOString() } },
        ],
      },
      sort: 'expiresAt',
      depth: 1,
      pagination: false,
      overrideAccess: true,
      req,
    })
    const links: ActiveShare[] = found.docs.map((d) => ({
      id: d.id,
      url: previewUrl(deps.baseUrl, d.token),
      expiresAt: d.expiresAt,
      createdAt: d.createdAt,
      createdBy: typeof d.createdBy === 'object' && d.createdBy ? (d.createdBy.name ?? null) : null,
    }))
    return json({ links })
  }

const RevokeBody = z.object({ id: z.coerce.number().int().positive() })

export const revokeShareHandler =
  (deps: ShareDeps = realDeps) =>
  async (req: PayloadRequest): Promise<Response> => {
    if (!isCmsUser(req.user)) return json({ error: 'Nicht angemeldet' }, 401)
    const parsed = RevokeBody.safeParse(await readBody(req))
    if (!parsed.success) return json({ error: 'Ungültige Anfrage' }, 400)

    const share = await req.payload
      .findByID({ collection: 'preview-shares', id: parsed.data.id, depth: 0, overrideAccess: true, req })
      .catch(() => null)
    if (!share || !(await canRead(req, share.docCollection, share.docId))) return json({ error: 'Nicht gefunden' }, 404)

    if (!share.revokedAt) {
      await req.payload.update({
        collection: 'preview-shares',
        id: share.id,
        data: { revokedAt: deps.now().toISOString() },
        overrideAccess: true,
        req,
      })
    }
    return json({ ok: true })
  }

export const previewShareEndpoints = (deps: ShareDeps = realDeps): Endpoint[] => [
  { path: '/preview-share/create', method: 'post', handler: createShareHandler(deps) },
  { path: '/preview-share/list', method: 'get', handler: listSharesHandler(deps) },
  { path: '/preview-share/revoke', method: 'post', handler: revokeShareHandler(deps) },
]
