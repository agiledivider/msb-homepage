import { createLocalReq, docAccessOperation, docAccessOperationGlobal, type PayloadRequest } from 'payload'
import { formatAdminURL } from 'payload/shared'
import { getPayloadClient } from '@/lib/getPayload'
import { type PublicCollection, requestCmsUser } from '@/lib/publicData'

/** What a page of the site shows: one entry, or for the start page its hero. */
export type EditTarget = { collection: PublicCollection; id: number } | { global: 'heroSettings' }

/** The same check with which the CMS decides between its edit form and a read-only one. */
async function mayUpdate(target: EditTarget, req: PayloadRequest): Promise<boolean> {
  const { payload } = req
  if ('global' in target) {
    const globalConfig = payload.config.globals.find((g) => g.slug === target.global)
    return Boolean(globalConfig && (await docAccessOperationGlobal({ globalConfig, req })).update)
  }
  const collection = payload.collections[target.collection]
  return Boolean((await docAccessOperation({ collection, id: target.id, req })).update)
}

/**
 * Where this request's person edits what the page shows (S5.8), or undefined
 * for visitors, for people without the right to, and in the static site.
 */
export async function editHref(target: EditTarget): Promise<string | undefined> {
  if (process.env.STATIC_EXPORT === 'true') return undefined
  const user = await requestCmsUser()
  if (!user) return undefined
  const payload = await getPayloadClient()
  const req = await createLocalReq({ user }, payload)
  if (!(await mayUpdate(target, req))) return undefined
  const path =
    'global' in target
      ? (`/globals/${target.global}` as const)
      : (`/collections/${target.collection}/${target.id}` as const)
  return formatAdminURL({ adminRoute: payload.config.routes.admin, path })
}
