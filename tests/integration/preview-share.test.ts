/**
 * S5.25: an editor shares one draft with someone who has no CMS account. The
 * link opens exactly that draft, for the lifetime the editor chose, until it
 * expires or is withdrawn. Tier B: Payload on a throwaway SQLite DB; every test
 * makes its own posts and links.
 */
import { randomUUID } from 'node:crypto'
import type { Payload, PayloadRequest } from 'payload'
import { createLocalReq } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'
import type { ShareLifetime } from '@/lib/previewShare'
import { EDITORIAL_SKIP } from '@/plugins/editorial/types'
import {
  createShareHandler,
  listSharesHandler,
  revokeShareHandler,
  type ShareDeps,
} from '@/plugins/previewShare/endpoints'

let payload: Payload
let editor: Record<string, unknown>

const NOW = new Date('2026-12-01T10:00:00Z')
const HOUR = 60 * 60 * 1000
const at = (ms: number) => new Date(NOW.getTime() + ms)
const deps = (now = NOW): ShareDeps => ({ now: () => now, baseUrl: 'https://cms.example.org' })

beforeAll(async () => {
  const { getPayloadClient } = await import('@/lib/getPayload')
  payload = await getPayloadClient()
  const user = await payload.create({
    collection: 'users',
    data: { email: `share-${randomUUID()}@test.de`, password: 'local-password', name: 'Erika Editor' } as never,
  })
  editor = { ...user, collection: 'users' }
})

const request = async (user: unknown, opts: { body?: unknown; query?: Record<string, unknown> } = {}) => {
  const req = (await createLocalReq({ user: user as never }, payload)) as PayloadRequest
  Object.assign(req, { json: async () => opts.body ?? {}, query: opts.query ?? {} })
  return req
}

const aDraft = async (collection: 'blog' | 'events', title: string) =>
  payload.create({
    collection,
    data: {
      title,
      slug: `share-${randomUUID()}`,
      _status: 'draft',
      reviewStatus: 'draft',
      ...(collection === 'events' ? { date: '2026-12-24T18:00:00.000Z' } : {}),
    } as never,
    draft: true,
    context: { [EDITORIAL_SKIP]: true },
  })

const share = async (collection: 'blog' | 'events', id: number, lifetime: ShareLifetime = '1d', now = NOW) => {
  const res = await createShareHandler(deps(now))(await request(editor, { body: { collection, id, lifetime } }))
  expect(res.status).toBe(201)
  const body = (await res.json()) as { id: number; url: string; expiresAt: string }
  return { ...body, token: new URL(body.url).searchParams.get('t') ?? '' }
}

const open = async (token: string, now: Date) => {
  const { findByPreviewToken } = await import('@/lib/publicData')
  return findByPreviewToken(token, now)
}

describe('sharing a draft preview', () => {
  it('opens the latest draft of exactly that post, without a login', async () => {
    const post = await aDraft('blog', 'Erster Stand')
    await aDraft('blog', 'Fremder Entwurf')
    const link = await share('blog', post.id)
    expect(link.url).toMatch(/^https:\/\/cms\.example\.org\/preview\/link\?t=[A-Za-z0-9_-]{32}$/)

    await payload.update({
      collection: 'blog',
      id: post.id,
      data: { title: 'Neuer Stand' } as never,
      draft: true,
      context: { [EDITORIAL_SKIP]: true },
    })

    const found = await open(link.token, at(HOUR))
    expect(found?.collection).toBe('blog')
    expect(found?.doc.id).toBe(post.id)
    expect(found?.doc.title).toBe('Neuer Stand')
  })

  it('works for events too', async () => {
    const ev = await aDraft('events', 'Geheimes Treffen')
    const found = await open((await share('events', ev.id)).token, NOW)
    expect(found).toMatchObject({ collection: 'events', doc: { id: ev.id } })
  })

  it.each([
    ['1h', 1 * HOUR],
    ['1d', 24 * HOUR],
    ['7d', 7 * 24 * HOUR],
  ] as const)('stays valid for the chosen %s and no longer', async (lifetime, ms) => {
    const post = await aDraft('blog', `Läuft ab ${lifetime}`)
    const link = await share('blog', post.id, lifetime)
    expect(link.expiresAt).toBe(at(ms).toISOString())
    expect(await open(link.token, at(ms - 1000))).toBeDefined()
    expect(await open(link.token, at(ms + 1000))).toBeUndefined()
  })

  it('stops working once withdrawn, and shows only active links', async () => {
    const post = await aDraft('blog', 'Zurückgezogen')
    const keep = await share('blog', post.id, '7d')
    const gone = await share('blog', post.id, '1d')
    await share('blog', post.id, '1h', at(-2 * HOUR)) // already expired

    const res = await revokeShareHandler(deps())(await request(editor, { body: { id: gone.id } }))
    expect(res.status).toBe(200)
    expect(await open(gone.token, NOW)).toBeUndefined()
    expect(await open(keep.token, NOW)).toBeDefined()

    const list = await listSharesHandler(deps())(
      await request(editor, { query: { collection: 'blog', id: String(post.id) } }),
    )
    const { links } = (await list.json()) as { links: { id: number; url: string; createdBy: string | null }[] }
    expect(links.map((l) => l.id)).toEqual([keep.id])
    expect(links[0]).toMatchObject({ url: keep.url, createdBy: 'Erika Editor' })
  })

  it("can't be changed to reach another draft", async () => {
    const post = await aDraft('blog', 'Geteilt')
    const { token } = await share('blog', post.id)
    const flipped = `${token.slice(0, -1)}${token.endsWith('A') ? 'B' : 'A'}`
    expect(await open(flipped, NOW)).toBeUndefined()
    expect(await open('', NOW)).toBeUndefined()
  })

  it('is only for CMS accounts, and only for documents that exist', async () => {
    const post = await aDraft('blog', 'Nur Redaktion')
    const create = createShareHandler(deps())
    const body = { collection: 'blog', id: post.id, lifetime: '1d' }

    expect((await create(await request(null, { body }))).status).toBe(401)
    expect((await create(await request({ id: 1, collection: 'payload-mcp-api-keys' }, { body }))).status).toBe(401)
    expect((await create(await request(editor, { body: { ...body, id: 999_999 } }))).status).toBe(404)
    expect((await create(await request(editor, { body: { ...body, lifetime: '1y' } }))).status).toBe(400)
    expect((await create(await request(editor, { body: { ...body, collection: 'pages' } }))).status).toBe(400)
  })

  it('keeps its links out of the generic API', async () => {
    const post = await aDraft('blog', 'API')
    await share('blog', post.id)
    for (const user of [null, editor]) {
      await expect(
        payload.find({ collection: 'preview-shares', overrideAccess: false, user: user as never }),
      ).rejects.toThrow(/keine Berechtigung/)
    }
  })
})
