/**
 * Access ended by the nightly check (S2.15) while PASSWORD_LOGIN=on, the
 * emergency switch: Payload's own login check then runs beside ours.
 */
import { randomUUID } from 'node:crypto'
import type { Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

process.env.PASSWORD_LOGIN = 'on'
process.env.KANIDM_ISSUER = 'https://idm.test.invalid'
process.env.KANIDM_CLIENT_ID = 'payload'
process.env.KANIDM_CLIENT_SECRET = 'test-secret'

let payload: Payload
let admin: number
const password = 'local-password'

/** An account as the check leaves it: ended, with the roles it still has. */
const anEndedAccount = async (roles: number[]) => {
  const email = `${randomUUID()}@test.de`
  const data = { email, password, sub: randomUUID(), roles, kanidmAccessEndedAt: new Date().toISOString() }
  await payload.create({ collection: 'users', data: data as never })
  return email
}
const login = (email: string) => payload.login({ collection: 'users', data: { email, password } })

beforeAll(async () => {
  const { getPayloadClient } = await import('@/lib/getPayload')
  payload = await getPayloadClient()
  admin = (await payload.create({ collection: 'roles', data: { name: 'Administrator' } as never })).id
})

describe('with password login on', () => {
  it('the emergency admin gets in with the password, and stays in', async () => {
    const { token } = await login(await anEndedAccount([admin]))
    const headers = new Headers({ Authorization: `JWT ${token}` })
    expect((await payload.auth({ headers })).user).not.toBeNull()
  })

  it('someone who lost access cannot log in', async () => {
    await expect(login(await anEndedAccount([]))).rejects.toThrow('CMS-Gruppe')
  })

  it('a login from before cannot be renewed', async () => {
    const email = `${randomUUID()}@test.de`
    const user = await payload.create({ collection: 'users', data: { email, password } as never })
    const { token } = await login(email)
    const data = { kanidmAccessEndedAt: new Date().toISOString() }
    await payload.update({ collection: 'users', id: user.id, data })

    const { handleEndpoints } = await import('payload')
    const { default: config } = await import('@payload-config')
    const res = await handleEndpoints({
      config,
      request: new Request('http://localhost:3000/api/users/refresh-token', {
        method: 'POST',
        headers: { Authorization: `JWT ${token}` },
      }),
    })
    expect(res.status).toBe(403)
    expect(await res.text()).not.toContain('refreshedToken')
  })
})
