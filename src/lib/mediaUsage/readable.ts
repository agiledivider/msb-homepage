import { type CollectionSlug, Forbidden, type GlobalSlug, type PayloadRequest } from 'payload'
import type { MediaUsage } from './find'

const unlessForbidden = async <T>(read: Promise<T>): Promise<T | null> =>
  read.catch((error: unknown) => {
    if (error instanceof Forbidden) return null
    throw error
  })

/** The usages in entries this request's user may read. */
export async function readableUsages(req: PayloadRequest, usages: MediaUsage[]): Promise<MediaUsage[]> {
  const access = { req, user: req.user, overrideAccess: false, depth: 0 } as const
  const readable = await Promise.all(
    [...new Set(usages.map((u) => u.slug))].map(async (slug): Promise<MediaUsage[]> => {
      const here = usages.filter((u) => u.slug === slug)
      const ids = here.flatMap((u) => u.id ?? [])
      if (!ids.length) {
        return (await unlessForbidden(req.payload.findGlobal({ slug: slug as GlobalSlug, ...access }))) ? here : []
      }
      const found = await unlessForbidden(
        req.payload.find({
          collection: slug as CollectionSlug,
          where: { id: { in: ids } },
          pagination: false,
          select: {},
          ...access,
        }),
      )
      const allowed = new Set<unknown>(found?.docs.map((doc) => doc.id))
      return here.filter((u) => allowed.has(u.id))
    }),
  )
  return readable.flat()
}
