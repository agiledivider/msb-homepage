/**
 * Live content only leaves the site through a reviewer (S2.10).
 *
 * Drives Payload's real REST routes with real logins on a throwaway SQLite DB
 * and looks at the result the way a visitor does (`findPublic`): whatever an
 * editor sends, the live version stays online and unchanged, and the change
 * waits as a draft. Reviewers publish, unpublish and delete as before.
 */
import { randomUUID } from 'node:crypto'
import configPromise from '@payload-config'
import { handleEndpoints, type Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'
import { findPublic, type PublicCollection } from '@/lib/publicData'
import { EDITORIAL_SKIP } from '@/plugins/editorial/types'

const COLLECTIONS = ['blog', 'events', 'series', 'pages', 'workshops'] as const satisfies PublicCollection[]
const FILED = ['blog', 'events', 'pages'] as const

type Doc = Record<string, unknown> & { id: number }
type Result = { status: number; body: Record<string, unknown> & { errors?: { message: string }[]; docs?: Doc[] } }

let payload: Payload
let editor: string
let reviewer: string

const aLogin = async (label: string, permissionNames: string[]): Promise<string> => {
  const permissions: number[] = []
  for (const name of permissionNames) {
    const found = await payload.find({ collection: 'permissions' as never, where: { name: { equals: name } } })
    const perm =
      found.docs[0] ??
      (await payload.create({ collection: 'permissions' as never, data: { type: 'single', name } as never })) // prettier-ignore
    permissions.push((perm as unknown as Doc).id)
  }
  const role = await payload.create({ collection: 'roles' as never, data: { name: label, permissions } as never })
  const email = `${label}@test.de`
  await payload.create({
    collection: 'users',
    data: { email, password: 'local-password', roles: [(role as unknown as Doc).id] } as never,
  })
  const { token } = await payload.login({ collection: 'users', data: { email, password: 'local-password' } })
  return token as string
}

beforeAll(async () => {
  const { getPayloadClient } = await import('@/lib/getPayload')
  payload = await getPayloadClient()
  // Delete rights too: the seeded Redakteur has none, but roles can be edited in the CMS.
  const all = COLLECTIONS.flatMap((c) => ['create', 'read', 'update', 'delete'].map((a) => `${c}:${a}`))
  editor = await aLogin(`live-editor-${randomUUID()}`, all)
  reviewer = await aLogin(`live-reviewer-${randomUUID()}`, [...all, 'editorial:review'])
})

/** One request to the CMS's REST API, routed by Payload like in production. */
const rest = async (token: string, method: string, path: string, data?: unknown): Promise<Result> => {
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

const aDoc = async (collection: PublicCollection, overrides: Record<string, unknown> = {}): Promise<Doc> =>
  (await payload.create({
    collection,
    data: {
      title: 'Alt',
      slug: `live-${randomUUID()}`,
      ...(collection === 'events' ? { date: '2027-03-01T17:00:00.000Z' } : {}),
      ...overrides,
    } as never,
    context: { [EDITORIAL_SKIP]: true },
    depth: 0,
  })) as unknown as Doc
const aLiveDoc = (collection: PublicCollection, overrides: Record<string, unknown> = {}) =>
  aDoc(collection, { _status: 'published', reviewStatus: 'approved', ...overrides })

/** What a visitor sees: undefined when the document is not on the site. */
const online = async (collection: PublicCollection, id: number) =>
  (await findPublic({ collection, where: { id: { equals: id } }, depth: 0 })).docs[0] as unknown as Doc | undefined
/** What the CMS form shows: the newest version. */
const newest = async (collection: PublicCollection, id: number) =>
  (await payload.findByID({ collection, id, draft: true, depth: 0 })) as unknown as Doc

const aFolder = async () =>
  (await payload.create({
    collection: 'payload-folders' as never,
    data: { name: `Ordner ${randomUUID()}` } as never,
  })) as unknown as Doc
const only = (...docs: Doc[]) => docs.map((d, i) => `where[id][in][${i}]=${d.id}`).join('&')
const approve = (collection: string, id: number) =>
  rest(reviewer, 'POST', '/editorial/transition', { collection, id, action: 'approve' })

describe.each(COLLECTIONS)('an editor changing live content (%s)', (collection) => {
  it.each([
    ['submit', '', { _status: 'published' }, 'in_review'],
    ['save draft', '?draft=true', { _status: 'draft' }, 'draft'],
    ['autosave', '?draft=true&autosave=true', { _status: 'draft' }, 'draft'],
    ['draft status without the draft flag', '', { _status: 'draft' }, 'draft'],
    ['no status at all', '', {}, 'in_review'],
    ['submit with the draft flag', '?draft=true', { _status: 'published' }, 'in_review'],
    ['unpublish in all languages', '?unpublishAllLocales=true', { _status: 'draft' }, 'draft'],
    ['publish in all languages', '?publishAllLocales=true', { _status: 'published' }, 'in_review'],
  ])('keeps the live version online: %s', async (_name, query, status, reviewStatus) => {
    const doc = await aLiveDoc(collection)

    const res = await rest(editor, 'PATCH', `/${collection}/${doc.id}${query}`, { title: 'Neu', ...status })

    expect(res.status).toBe(200)
    expect((await online(collection, doc.id))?.title).toBe('Alt')
    expect(await newest(collection, doc.id)).toMatchObject({ title: 'Neu', _status: 'draft', reviewStatus })
  })

  it.each([
    ['submit', '', { _status: 'published' }, 'in_review'],
    ['the list view’s bulk edit', '&draft=true', { _status: 'published' }, 'in_review'],
    ['save draft', '&draft=true', { _status: 'draft' }, 'draft'],
    ['draft status without the draft flag', '', { _status: 'draft' }, 'draft'],
  ])('keeps every live version online in bulk: %s', async (_name, query, status, reviewStatus) => {
    const docs = [await aLiveDoc(collection), await aLiveDoc(collection)]

    const res = await rest(editor, 'PATCH', `/${collection}?${only(...docs)}${query}`, { title: 'Neu', ...status })

    expect(res.status).toBe(200)
    for (const { id } of docs) {
      expect((await online(collection, id))?.title).toBe('Alt')
      expect(await newest(collection, id)).toMatchObject({ title: 'Neu', _status: 'draft', reviewStatus })
    }
  })

  it('refuses to unpublish, alone and in bulk, and says why', async () => {
    const doc = await aLiveDoc(collection)

    const single = await rest(editor, 'PATCH', `/${collection}/${doc.id}?unpublishAllLocales=true`, {
      _status: 'draft',
    })
    const bulk = await rest(editor, 'PATCH', `/${collection}?${only(doc)}`, { _status: 'draft' })

    expect(single.status).toBe(403)
    expect(single.body.errors?.[0].message).toMatch(/Reviewer/)
    // the list view reads `docs` and `errors` of a failed bulk request
    expect(bulk.body).toMatchObject({ docs: [], errors: [{ message: expect.stringMatching(/Reviewer/) }] })
    expect((await online(collection, doc.id))?.title).toBe('Alt')
    expect((await newest(collection, doc.id))._status).toBe('published')
  })

  it.each(['', '?draft=false', '?draft=true'])('restores an old version as a draft (%s)', async (query) => {
    const doc = await aLiveDoc(collection, { title: 'Uralt' })
    await rest(reviewer, 'PATCH', `/${collection}/${doc.id}`, { title: 'Alt', _status: 'published' })
    const versions = await payload.findVersions({
      collection,
      where: { parent: { equals: doc.id } },
      sort: 'createdAt',
    })
    const oldest = versions.docs.find((v) => (v.version as { title?: string }).title === 'Uralt')

    const res = await rest(editor, 'POST', `/${collection}/versions/${oldest?.id}${query}`)

    expect(res.status).toBe(200)
    expect((await online(collection, doc.id))?.title).toBe('Alt')
    expect(await newest(collection, doc.id)).toMatchObject({ title: 'Uralt', _status: 'draft', reviewStatus: 'draft' })
  })

  it('keeps the live version when a newer unsubmitted draft exists', async () => {
    const doc = await aLiveDoc(collection)
    await rest(editor, 'PATCH', `/${collection}/${doc.id}?draft=true`, { title: 'Entwurf', _status: 'draft' })

    await rest(editor, 'PATCH', `/${collection}/${doc.id}`, { title: 'Entwurf 2' })
    expect((await online(collection, doc.id))?.title).toBe('Alt')
    expect(await newest(collection, doc.id)).toMatchObject({ title: 'Entwurf 2', reviewStatus: 'draft' })

    await rest(editor, 'PATCH', `/${collection}/${doc.id}`, { title: 'Entwurf 3', _status: 'published' })
    expect((await online(collection, doc.id))?.title).toBe('Alt')
    expect(await newest(collection, doc.id)).toMatchObject({ title: 'Entwurf 3', reviewStatus: 'in_review' })
  })

  it('goes live once a reviewer approves the submitted change', async () => {
    const doc = await aLiveDoc(collection)
    await rest(editor, 'PATCH', `/${collection}/${doc.id}`, { title: 'Neu', _status: 'published' })

    expect((await approve(collection, doc.id)).status).toBe(200)

    expect((await online(collection, doc.id))?.title).toBe('Neu')
  })

  it('still checks required fields when a change is submitted', async () => {
    const doc = await aLiveDoc(collection)

    const res = await rest(editor, 'PATCH', `/${collection}/${doc.id}`, { title: '', _status: 'published' })

    expect(res.status).toBe(400)
    expect((await newest(collection, doc.id)).title).toBe('Alt')
  })

  it('cannot delete a live document, alone or in bulk, but can delete a never-published draft', async () => {
    const live = await aLiveDoc(collection)
    const draft = await aDoc(collection)
    const withDraft = await aLiveDoc(collection)
    await rest(editor, 'PATCH', `/${collection}/${withDraft.id}?draft=true`, { title: 'Entwurf', _status: 'draft' })

    expect((await rest(editor, 'DELETE', `/${collection}/${live.id}`)).status).toBe(403)
    const bulk = await rest(editor, 'DELETE', `/${collection}?${only(live, withDraft, draft)}`)

    expect(bulk.body.docs?.map((d) => d.id)).toEqual([draft.id])
    expect(bulk.body.errors?.map((e) => e.message)).toEqual([
      expect.stringMatching(/Reviewer/),
      expect.stringMatching(/Reviewer/),
    ])
    expect(await online(collection, live.id)).toBeDefined()
    expect(await online(collection, withDraft.id)).toBeDefined()
    expect((await newest(collection, withDraft.id)).title).toBe('Entwurf')
    const own = await aDoc(collection)
    expect((await rest(editor, 'DELETE', `/${collection}/${own.id}`)).status).toBe(200)
  })
})

describe.each(COLLECTIONS)('a reviewer (%s)', (collection) => {
  it('publishes a change at once, alone and in bulk', async () => {
    const doc = await aLiveDoc(collection)

    await rest(reviewer, 'PATCH', `/${collection}/${doc.id}`, { title: 'Neu', _status: 'published' })
    expect((await online(collection, doc.id))?.title).toBe('Neu')

    await rest(reviewer, 'PATCH', `/${collection}?${only(doc)}&draft=true`, { title: 'Neuer', _status: 'published' })
    expect((await online(collection, doc.id))?.title).toBe('Neuer')
  })

  it('unpublishes, alone and in bulk', async () => {
    const [one, two] = [await aLiveDoc(collection), await aLiveDoc(collection)]

    await rest(reviewer, 'PATCH', `/${collection}/${one.id}?unpublishAllLocales=true`, { _status: 'draft' })
    await rest(reviewer, 'PATCH', `/${collection}?${only(two)}`, { _status: 'draft' })

    expect(await online(collection, one.id)).toBeUndefined()
    expect(await online(collection, two.id)).toBeUndefined()
  })

  it('restores an old version straight to the site', async () => {
    const doc = await aLiveDoc(collection, { title: 'Uralt' })
    const { docs } = await payload.findVersions({ collection, where: { parent: { equals: doc.id } } })
    await rest(reviewer, 'PATCH', `/${collection}/${doc.id}`, { title: 'Alt', _status: 'published' })

    await rest(reviewer, 'POST', `/${collection}/versions/${docs[0].id}?draft=false`)

    expect((await online(collection, doc.id))?.title).toBe('Uralt')
  })

  it('deletes live documents', async () => {
    const doc = await aLiveDoc(collection)

    expect((await rest(reviewer, 'DELETE', `/${collection}/${doc.id}`)).status).toBe(200)

    expect(await online(collection, doc.id)).toBeUndefined()
  })
})

describe.each(FILED)('an editor filing live content (%s)', (collection) => {
  const layout = [{ blockType: 'sectionHeading', heading: 'Bleibt' }]
  const extra = collection === 'pages' ? { layout } : {}

  it('takes effect live, without review: single, bulk and from the form', async () => {
    const [folder, other] = [await aFolder(), await aFolder()]
    const doc = await aLiveDoc(collection, extra)

    await rest(editor, 'PATCH', `/${collection}/${doc.id}`, { folder: folder.id })
    expect(await online(collection, doc.id)).toMatchObject({ title: 'Alt', folder: folder.id })

    await rest(editor, 'PATCH', `/${collection}?${only(doc)}`, { folder: other.id })
    expect(await online(collection, doc.id)).toMatchObject({ title: 'Alt', folder: other.id })

    // the form sends every field, with the publish button's status
    const form = await newest(collection, doc.id)
    await rest(editor, 'PATCH', `/${collection}/${doc.id}`, { ...form, folder: folder.id, _status: 'published' })
    expect(await online(collection, doc.id)).toMatchObject({ title: 'Alt', folder: folder.id })
    expect((await newest(collection, doc.id))._status).toBe('published')
  })

  it.each(['single', 'bulk'])('files both versions and keeps an unsubmitted draft (%s)', async (mode) => {
    const folder = await aFolder()
    const doc = await aLiveDoc(collection, extra)
    const plain = await aLiveDoc(collection, extra)
    await rest(editor, 'PATCH', `/${collection}/${doc.id}?draft=true`, { title: 'Entwurf', _status: 'draft' })

    const path = mode === 'single' ? `/${collection}/${doc.id}` : `/${collection}?${only(doc, plain)}`
    expect((await rest(editor, 'PATCH', path, { folder: folder.id })).status).toBe(200)

    const live = await online(collection, doc.id)
    expect(live).toMatchObject({ title: 'Alt', folder: folder.id })
    if (collection === 'pages') expect(live?.layout).toMatchObject(layout)
    expect(await newest(collection, doc.id)).toMatchObject({
      title: 'Entwurf',
      folder: folder.id,
      _status: 'draft',
      reviewStatus: 'draft',
    })
    if (mode === 'bulk') expect(await online(collection, plain.id)).toMatchObject({ folder: folder.id })
  })

  it('keeps content and drafts when its folder is deleted', async () => {
    const folder = await aFolder()
    const doc = await aLiveDoc(collection, { ...extra, folder: folder.id })
    await rest(editor, 'PATCH', `/${collection}/${doc.id}?draft=true`, { title: 'Entwurf', _status: 'draft' })

    expect((await rest(editor, 'DELETE', `/payload-folders/${folder.id}`)).status).toBe(200)

    const live = await online(collection, doc.id)
    expect(live?.title).toBe('Alt')
    expect(live?.folder).not.toBe(folder.id)
    expect((await newest(collection, doc.id)).title).toBe('Entwurf')
  })
})

describe('other ways in', () => {
  it('cannot replace a live post by creating one with its id', async () => {
    const doc = await aLiveDoc('blog')

    await rest(editor, 'POST', '/blog', { id: doc.id, title: 'Neu', slug: `live-${randomUUID()}`, _status: 'draft' })

    expect((await online('blog', doc.id))?.title).toBe('Alt')
  })

  it('leaves a never-published draft as it was: submitting puts it into review', async () => {
    const doc = await aDoc('blog')

    await rest(editor, 'PATCH', `/blog/${doc.id}`, { title: 'Neu', _status: 'published' })

    expect(await online('blog', doc.id)).toBeUndefined()
    expect(await newest('blog', doc.id)).toMatchObject({ title: 'Neu', reviewStatus: 'in_review' })
  })
})
