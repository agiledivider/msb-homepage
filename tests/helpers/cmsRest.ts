/** Real logins and real REST requests against the CMS under test, for tests that act as an editor or a reviewer. */
import configPromise from '@payload-config'
import { handleEndpoints, type Payload } from 'payload'

export type Doc = Record<string, unknown> & { id: number }
export type Result = {
  status: number
  body: Record<string, unknown> & { errors?: { message: string }[]; docs?: Doc[]; doc?: Doc; error?: string }
}
export type Login = { id: number; token: string }

/** A new account with exactly these permissions; `label` has to be unique in the test DB. */
export const aLogin = async (payload: Payload, label: string, permissionNames: string[]): Promise<Login> => {
  const permissions: number[] = []
  for (const name of permissionNames) {
    const found = await payload.find({ collection: 'permissions' as never, where: { name: { equals: name } } })
    const perm =
      found.docs[0] ??
      (await payload.create({ collection: 'permissions' as never, data: { type: 'single', name } as never }))
    permissions.push((perm as unknown as Doc).id)
  }
  const role = await payload.create({ collection: 'roles' as never, data: { name: label, permissions } as never })
  const email = `${label}@test.de`
  const { id } = await payload.create({
    collection: 'users',
    data: { email, password: 'local-password', roles: [(role as unknown as Doc).id] } as never,
  })
  const { token } = await payload.login({ collection: 'users', data: { email, password: 'local-password' } })
  return { id: id as number, token: token as string }
}

/** One request to the CMS's REST API, routed by Payload like in production. */
export const rest = async (token: string, method: string, path: string, data?: unknown): Promise<Result> => {
  const res = await handleEndpoints({
    config: configPromise,
    request: new Request(`http://localhost:3000/api${path}`, {
      method,
      headers: { Authorization: `JWT ${token}`, ...(data ? { 'Content-Type': 'application/json' } : {}) },
      ...(data ? { body: JSON.stringify(data) } : {}),
    }),
  })
  return { status: res.status, body: (await res.json()) as Result['body'] }
}
