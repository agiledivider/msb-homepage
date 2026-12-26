/**
 * Leaving the CMS (S2.12): real Payload with the real Kanidm callback on a
 * throwaway DB, set up like a server: password login off, Kanidm faked at the
 * network boundary. With password login on, Payload refuses to create an
 * account without a password, which hides the re-created account.
 */
import { SignJWT } from 'jose'
import type { Payload, PayloadRequest } from 'payload'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { textBefore } from '@/lib/textBefore'

// Read when the config module loads, so set before the dynamic import below.
process.env.PASSWORD_LOGIN = 'off'
process.env.KANIDM_ISSUER = 'https://idm.test.invalid'
process.env.KANIDM_CLIENT_ID = 'msb-payload'
process.env.KANIDM_CLIENT_SECRET = 'test-secret'

let payload: Payload
let callback: (req: PayloadRequest) => Promise<Response>
let userinfo: Record<string, unknown> = {}
const roleIds: Record<string, number> = {}

const fakeKanidm = async (input: RequestInfo | URL): Promise<Response> =>
  String(input).endsWith('/oauth2/token')
    ? Response.json({ access_token: 'fake-access-token' })
    : Response.json(userinfo)

const aUser = (email: string, role: string) =>
  payload.create({ collection: 'users', data: { email, name: email, roles: [roleIds[role]] } as never })

beforeAll(async () => {
  vi.stubGlobal('fetch', vi.fn(fakeKanidm))
  const { getPayloadClient } = await import('@/lib/getPayload')
  payload = await getPayloadClient()
  for (const name of ['Administrator', 'Redakteur']) {
    const role = await payload.create({ collection: 'roles' as never, data: { name } as never })
    roleIds[name] = (role as unknown as { id: number }).id
  }
  const endpoint = (payload.collections.users.config.endpoints || []).find((e) => e.path === '/oauth/kanidm/callback')
  if (!endpoint) throw new Error('Kanidm callback endpoint not registered — is the OIDC plugin enabled?')
  callback = endpoint.handler as unknown as typeof callback
})

afterAll(() => {
  vi.unstubAllGlobals()
})

describe('someone removed from the CMS is out on their next request (S2.12)', () => {
  /** Signs in through Kanidm and returns the headers the browser then sends. */
  const signIn = async (email: string) => {
    userinfo = { sub: `sub-${email}`, email, email_verified: true, name: email, cms_roles: ['editor'] }
    const res = await callback({
      method: 'GET',
      query: { code: 'fake-code' },
      headers: new Headers(),
      payload,
      context: {},
    } as unknown as PayloadRequest)
    return new Headers({
      Cookie: textBefore(res.headers.get('Set-Cookie') ?? '', ';'),
      'Sec-Fetch-Site': 'same-origin',
    })
  }
  const whoIs = async (headers: Headers) =>
    (await payload.auth({ headers })).user as unknown as { id: number; email: string; roles: { name: string }[] } | null
  const accounts = async (email: string) =>
    (await payload.count({ collection: 'users', where: { email: { equals: email } } })).totalDocs

  it('keeps a signed-in editor signed in, with their roles', async () => {
    const user = await whoIs(await signIn('stays@test.de'))
    expect(user?.email).toBe('stays@test.de')
    expect(user?.roles.map((r) => r.name)).toEqual(['Redakteur'])
  })

  it('locks out a deleted account and does not create it again', async () => {
    const headers = await signIn('deleted@test.de')
    const user = await whoIs(headers)
    await payload.delete({ collection: 'users', id: user?.id as number })

    expect(await whoIs(headers)).toBeNull()
    expect(await accounts('deleted@test.de')).toBe(0)
  })

  it("does not let a deleted account's login into the next account with the same number", async () => {
    const headers = await signIn('old-number@test.de')
    const user = await whoIs(headers)
    await payload.delete({ collection: 'users', id: user?.id as number })
    // SQLite hands the highest number out again
    const next = await aUser('new-number@test.de', 'Administrator')
    expect(next.id).toBe(user?.id)

    expect(await whoIs(headers)).toBeNull()
  })

  it('asks for a new sign-in after an admin changed the email address, without a second account', async () => {
    const headers = await signIn('before@test.de')
    const user = await whoIs(headers)
    await payload.update({ collection: 'users', id: user?.id as number, data: { email: 'after@test.de' } as never })

    expect(await whoIs(headers)).toBeNull()
    expect(await accounts('before@test.de')).toBe(0)
  })

  it('refuses a login token signed with another secret', async () => {
    const { id } = await aUser('forged@test.de', 'Administrator')
    const token = await new SignJWT({ id, collection: 'users', email: 'forged@test.de' })
      .setProtectedHeader({ alg: 'HS256' })
      .setExpirationTime('1h')
      .sign(new TextEncoder().encode('not-the-secret'))
    expect(await whoIs(new Headers({ Authorization: `JWT ${token}` }))).toBeNull()
  })
})
