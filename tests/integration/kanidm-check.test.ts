/**
 * The nightly check with Kanidm (S2.15): real Payload on a throwaway DB, set up
 * like a server (password login off). Kanidm is faked at `fetch`, with the
 * answers a real Kanidm 1.12.1 gave a service account in idm_mail_servers.
 */
import { randomUUID } from 'node:crypto'
import { type SQLiteAdapter, sql } from '@payloadcms/db-sqlite'
import { createLocalReq, type Payload, type PayloadRequest } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { textBefore } from '@/lib/textBefore'
import type { KanidmCheckConfig } from '@/plugins/kanidmCheck/directory'
import { elementAt } from '../helpers/elementAt'

// Read when the config module loads, so set before the dynamic imports below.
process.env.PASSWORD_LOGIN = 'off'
process.env.KANIDM_ISSUER = 'https://idm.test.invalid'
process.env.KANIDM_CLIENT_ID = 'payload'
process.env.KANIDM_CLIENT_SECRET = 'test-secret'

const CONFIG: KanidmCheckConfig = { issuer: 'https://idm.test.invalid', clientId: 'payload', token: 'fake.api.token' }
const EDITORS = 'dienst_payload'
const REVIEWERS = 'dienst_payload_reviewer'
const ADMINS = 'dienst_payload_admin'

type Person = { sub: string; email: string; group: string | null }
const spn = (name: string) => `${name}@idm.test.invalid`

/** Everyone the fake Kanidm knows, each in at most one CMS group. */
let people: Person[] = []
/** Replaces the search answer, to break it. */
let answer: ((entries: Entry[]) => Response | Promise<Response>) | null = null
let searches: { url: string; init?: RequestInit }[] = []
let userinfo: Record<string, unknown> = {}

type Entry = { attrs: Record<string, string[]> }
/** The answer to our search: the three groups (two nested in the first) and their people. */
const directory = (): Entry[] => {
  const inGroup = (g: string) => people.filter((p) => p.group === g).map((p) => spn(p.sub))
  const group = (name: string, member: string[], memberof: string[]): Entry => ({
    attrs: {
      class: ['group', ...(memberof.length ? ['memberof'] : []), 'object'],
      name: [name],
      spn: [spn(name)],
      uuid: [`uuid-${name}`],
      // Kanidm leaves out attributes without a value
      ...(member.length ? { member } : {}),
      ...(memberof.length ? { memberof, directmemberof: memberof } : {}),
    },
  })
  return [
    group(EDITORS, [spn(ADMINS), spn(REVIEWERS), ...inGroup(EDITORS)], []),
    group(REVIEWERS, inGroup(REVIEWERS), [spn(EDITORS)]),
    group(ADMINS, inGroup(ADMINS), [spn(EDITORS)]),
    ...people
      .filter((p) => p.group)
      .map((p) => ({
        attrs: {
          class: ['account', 'memberof', 'object', 'person'],
          name: [p.sub],
          spn: [spn(p.sub)],
          uuid: [p.sub],
          mail: [p.email],
          memberof: [spn('idm_all_persons'), ...new Set([spn(p.group as string), spn(EDITORS)])],
        },
      })),
  ]
}

const fakeKanidm = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const url = String(input)
  if (url.endsWith('/oauth2/token')) return Response.json({ access_token: 'fake-access-token' })
  if (url.includes('/userinfo')) return Response.json(userinfo)
  searches.push({ url, init })
  return answer ? answer(directory()) : Response.json({ entries: directory() })
}

let payload: Payload
let callback: (req: PayloadRequest) => Promise<Response>
let runKanidmCheck: typeof import('@/plugins/kanidmCheck/run').runKanidmCheck
const CLAIMS: Record<string, string[]> = {
  [EDITORS]: ['editor'],
  [REVIEWERS]: ['editor', 'reviewer'],
  [ADMINS]: ['editor', 'admin'],
}

/** Signs in through the real Kanidm callback; the headers the browser then sends, or null when refused. */
const signIn = async (person: Person) => {
  const cms_roles = person.group ? CLAIMS[person.group] : undefined
  userinfo = { sub: person.sub, email: person.email, email_verified: true, name: person.email, cms_roles }
  const req = { method: 'GET', query: { code: 'c' }, headers: new Headers(), payload, context: {} }
  const res = await callback(req as unknown as PayloadRequest)
  if (res.headers.get('Location') !== '/admin') return null
  return new Headers({ Cookie: textBefore(res.headers.get('Set-Cookie') ?? '', ';'), 'Sec-Fetch-Site': 'same-origin' })
}
const aPerson = (group: string | null): Person => {
  const sub = randomUUID()
  const person = { sub, email: `${sub}@test.de`, group }
  people.push(person)
  return person
}
const signedIn = async (group: string) => {
  const person = aPerson(group)
  const headers = (await signIn(person)) as Headers
  return { person, headers, id: (await account(person)).id }
}

const account = async (person: { email: string }) =>
  elementAt((await payload.find({ collection: 'users', where: { email: { equals: person.email } }, depth: 1 })).docs, 0)
const rolesOf = async (person: { email: string }) =>
  ((await account(person)).roles ?? []).map((r) => (r as { name: string }).name).sort()
const isLoggedIn = async (headers: Headers) => (await payload.auth({ headers })).user !== null

const aKeyFor = async (id: number) => {
  const apiKey = randomUUID()
  const data = { label: 'Claude', enableAPIKey: true, apiKey, user: id }
  await payload.create({ collection: 'payload-mcp-api-keys' as never, data: data as never })
  return apiKey
}
/** Status of a real call to the MCP endpoint with this key. */
const useKey = async (key: string) => {
  const endpoint = payload.config.endpoints.find((e) => e.path === '/mcp' && e.method === 'post')
  const req = (await createLocalReq({}, payload)) as PayloadRequest
  Object.assign(req, {
    url: 'http://localhost:3000/api/mcp',
    method: 'POST',
    headers: new Headers({
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      Authorization: `Bearer ${key}`,
    }),
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
  })
  try {
    return (await endpoint?.handler(req))?.status
  } catch (err) {
    return (err as { status?: number }).status
  }
}

/** Every run is a new night, so it is always due. */
let night = Date.UTC(2027, 0, 1, 2, 10)
const nextNight = () => {
  night += 24 * 60 * 60_000
  return new Date(night)
}
const check = () => runKanidmCheck(payload, CONFIG, nextNight())
const status = () => payload.findGlobal({ slug: 'kanidmCheck' })
const database = () => (payload.db as unknown as SQLiteAdapter).drizzle
const usersInDb = async () => [
  (await database().run(sql`SELECT * FROM users ORDER BY id`)).rows,
  (await database().run(sql`SELECT parent_id, path, roles_id FROM users_rels ORDER BY id`)).rows,
]

beforeAll(async () => {
  vi.stubGlobal('fetch', vi.fn(fakeKanidm))
  const { getPayloadClient } = await import('@/lib/getPayload')
  ;({ runKanidmCheck } = await import('@/plugins/kanidmCheck/run'))
  payload = await getPayloadClient()
  const permission = await payload.create({
    collection: 'permissions',
    data: { type: 'single', name: 'editorial:admin' } as never,
  })
  for (const name of ['Administrator', 'Reviewer', 'Redakteur']) {
    const permissions = name === 'Administrator' ? [permission.id] : []
    await payload.create({ collection: 'roles', data: { name, permissions } as never })
  }
  const endpoint = (payload.collections.users.config.endpoints || []).find((e) => e.path === '/oauth/kanidm/callback')
  callback = endpoint?.handler as unknown as typeof callback
})

afterAll(() => {
  vi.unstubAllGlobals()
})

// Each test has its own team, so the breaker and "no members" only see that test's people.
beforeEach(async () => {
  await payload.delete({ collection: 'users', where: { id: { exists: true } } })
  await payload.updateGlobal({
    slug: 'kanidmCheck',
    data: { lastOkAt: null, failingSince: null, failure: null, failureDetail: null },
  })
  people = []
  answer = null
  searches = []
})

describe('someone removed from all CMS groups in Kanidm', () => {
  it('loses login and AI keys, keeps the account, and can work again after signing in', async () => {
    const stays = await signedIn(EDITORS)
    const leaves = await signedIn(REVIEWERS)
    const [keyOfStays, keyOfLeaves] = [await aKeyFor(stays.id), await aKeyFor(leaves.id)]
    expect(await useKey(keyOfLeaves)).toBe(200)

    leaves.person.group = null
    expect(await check()).toBe('ok')

    expect(await isLoggedIn(leaves.headers)).toBe(false)
    expect(await useKey(keyOfLeaves)).toBe(401)
    expect(await rolesOf(leaves.person)).toEqual([])
    expect((await account(leaves.person)).id).toBe(leaves.id)
    expect(await isLoggedIn(stays.headers)).toBe(true)
    expect(await useKey(keyOfStays)).toBe(200)

    // back in a group: nothing until they sign in, then everything, the old key too
    leaves.person.group = EDITORS
    expect(await check()).toBe('ok')
    expect(await isLoggedIn(leaves.headers)).toBe(false)
    const headers = (await signIn(leaves.person)) as Headers
    expect(await isLoggedIn(headers)).toBe(true)
    expect(await rolesOf(leaves.person)).toEqual(['Redakteur'])
    expect(await useKey(keyOfLeaves)).toBe(200)
  })

  it('stays out when a sign-in brings no CMS role', async () => {
    await signedIn(EDITORS)
    const leaves = await signedIn(EDITORS)
    leaves.person.group = null
    await check()
    expect(await signIn(leaves.person)).toBeNull()
    expect(await isLoggedIn(leaves.headers)).toBe(false)
  })
})

it('gives a changed group its role, up and down', async () => {
  const [up, down] = [await signedIn(EDITORS), await signedIn(ADMINS)]
  up.person.group = REVIEWERS
  down.person.group = EDITORS
  expect(await check()).toBe('ok')
  expect(await rolesOf(up.person)).toEqual(['Redakteur', 'Reviewer'])
  expect(await rolesOf(down.person)).toEqual(['Redakteur'])
  expect(await isLoggedIn(up.headers)).toBe(true)
})

it('writes nothing to the accounts when nothing changed', async () => {
  await signedIn(ADMINS)
  const leaves = await signedIn(EDITORS)
  leaves.person.group = null
  await check()
  const before = await usersInDb()
  expect(await check()).toBe('ok')
  expect(await usersInDb()).toEqual(before)
})

it('asks Kanidm once a night, with the token in the header only', async () => {
  await signedIn(EDITORS)
  const now = nextNight()
  expect(await runKanidmCheck(payload, CONFIG, now)).toBe('ok')
  expect(await runKanidmCheck(payload, CONFIG, new Date(now.getTime() + 60 * 60_000))).toBe('not-due')
  expect(searches).toHaveLength(1)
  const { url, init } = elementAt(searches, 0)
  expect(url).toBe('https://idm.test.invalid/v1/raw/search')
  expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer fake.api.token')
  expect(String(init?.body)).not.toContain('fake.api.token')
})

describe('accounts for password login', () => {
  const aLocalAdmin = async (email: string, sub?: string) => {
    const { docs } = await payload.find({ collection: 'roles', where: { name: { equals: 'Administrator' } } })
    const user = await payload.create({
      collection: 'users',
      data: { email, sub, roles: [elementAt(docs, 0).id] } as never,
    })
    // with password login off, only an update stores a password
    await payload.update({ collection: 'users', id: user.id, data: { password: 'local-password' } })
    return user
  }

  it('without a Kanidm identity are never touched', async () => {
    const local = await aLocalAdmin('local@test.de')
    await signedIn(EDITORS)
    await check()
    expect(await rolesOf(local)).toEqual(['Administrator'])
    expect((await account(local)).kanidmAccessEndedAt).toBeFalsy()
  })

  it('keep the admin role when they once signed in with Kanidm; only Kanidm login and keys end', async () => {
    const emergency = await aLocalAdmin('emergency@test.de', randomUUID())
    const key = await aKeyFor(emergency.id)
    await signedIn(EDITORS)
    await check()
    expect(await rolesOf(emergency)).toEqual(['Administrator'])
    expect((await account(emergency)).kanidmAccessEndedAt).toBeTruthy()
    expect(await useKey(key)).toBe(401)
  })
})

describe('when in doubt, nobody loses anything', () => {
  const without = (name: string) => (entries: Entry[]) =>
    Response.json({ entries: entries.filter((e) => e.attrs.name?.[0] !== name) })

  const cases: [string, string, (entries: Entry[]) => Response | Promise<Response>][] = [
    ['Kanidm is unreachable', 'unreachable', () => Promise.reject(new TypeError('fetch failed'))],
    ['Kanidm answers 502', 'unreachable', () => new Response('Bad gateway', { status: 502 })],
    ['the token has expired', 'token-refused', () => Response.json('sessionexpired', { status: 401 })],
    ['the answer is no JSON', 'bad-answer', () => new Response('<html>')],
    ['the answer has another shape', 'bad-answer', () => Response.json(null)],
    ['the account may read nothing', 'groups-missing', () => Response.json({ entries: [] })],
    ['one group is missing', 'groups-missing', without(ADMINS)],
    [
      'the account may not see the people',
      'bad-answer',
      (entries) => Response.json({ entries: entries.filter((e) => e.attrs.class?.includes('group')) }),
    ],
  ]
  it.each(cases)('%s', async (_name, reason, broken) => {
    const editor = await signedIn(EDITORS)
    const gone = await signedIn(ADMINS)
    gone.person.group = null
    const before = await usersInDb()
    const failedAt = nextNight()
    if (reason === 'bad-answer') aPerson(REVIEWERS)
    answer = broken

    expect(await runKanidmCheck(payload, CONFIG, failedAt)).toBe('failed')
    expect(await usersInDb()).toEqual(before)
    expect(await isLoggedIn(editor.headers)).toBe(true)
    expect(await status()).toMatchObject({ failure: reason, failingSince: failedAt.toISOString() })

    // still failing an hour later: "since" stays; then it works and the notice is gone
    const later = new Date(failedAt.getTime() + 60 * 60_000)
    expect(await runKanidmCheck(payload, CONFIG, later)).toBe('failed')
    expect((await status()).failingSince).toBe(failedAt.toISOString())
    answer = null
    expect(await runKanidmCheck(payload, CONFIG, later)).toBe('ok')
    const recovered = await status()
    expect(recovered.lastOkAt).toBe(later.toISOString())
    expect(recovered.failure ?? recovered.failingSince ?? recovered.failureDetail ?? null).toBeNull()
    expect(await isLoggedIn(gone.headers)).toBe(false)
  })

  it('no members at all', async () => {
    const editor = await signedIn(EDITORS)
    editor.person.group = null
    expect(await check()).toBe('failed')
    expect((await status()).failure).toBe('no-members')
    expect(await isLoggedIn(editor.headers)).toBe(true)
  })

  it('most people gone at once', async () => {
    await signedIn(EDITORS)
    const leaving = [await signedIn(EDITORS), await signedIn(EDITORS), await signedIn(REVIEWERS)]
    for (const { person } of leaving) person.group = null
    expect(await check()).toBe('failed')
    expect(await status()).toMatchObject({ failure: 'too-many', failureDetail: '3 von 4' })
    for (const { headers } of leaving) expect(await isLoggedIn(headers)).toBe(true)
  })

  it('a write fails half way: all changes are undone', async () => {
    await signedIn(EDITORS)
    const [first, second] = [await signedIn(EDITORS), await signedIn(EDITORS)]
    first.person.group = null
    second.person.group = REVIEWERS
    const before = await usersInDb()
    await database().run(
      sql.raw(`CREATE TRIGGER broken BEFORE INSERT ON users_rels BEGIN SELECT RAISE(ABORT, 'disk full'); END`),
    )
    try {
      expect(await check()).toBe('failed')
    } finally {
      await database().run(sql`DROP TRIGGER broken`)
    }
    expect((await status()).failure).toBe('save-failed')
    expect(await usersInDb()).toEqual(before)
  })

  it('never writes the token to the log or the result', async () => {
    await signedIn(EDITORS)
    const logged = vi.spyOn(payload.logger, 'error')
    const token = 'secret\ntoken' // not allowed in a header: fetch would quote it in its error
    expect(await runKanidmCheck(payload, { ...CONFIG, token }, nextNight())).toBe('failed')
    expect(JSON.stringify([logged.mock.calls, await status()])).not.toContain('secret')
    logged.mockRestore()
  })
})

describe('the stored result', () => {
  it('is for admins only, and nobody can change it', async () => {
    const admin = await signedIn(ADMINS)
    const editor = await signedIn(EDITORS)
    const as = async (headers: Headers) => (await payload.auth({ headers })).user
    const read = async (user: unknown) =>
      payload.findGlobal({ slug: 'kanidmCheck', overrideAccess: false, user: user as never })
    await expect(read(await as(admin.headers))).resolves.toBeTruthy()
    await expect(read(await as(editor.headers))).rejects.toThrow()
    const change = payload.updateGlobal({
      slug: 'kanidmCheck',
      data: { lastOkAt: null },
      overrideAccess: false,
      user: (await as(admin.headers)) as never,
    })
    await expect(change).rejects.toThrow()
  })
})
