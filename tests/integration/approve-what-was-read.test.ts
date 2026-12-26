/**
 * Reviewers approve exactly what they read (S2.13).
 *
 * Real REST routes and logins on a throwaway SQLite DB; what is online is
 * checked the way a visitor sees it (`findPublic`). Every test uses its own documents.
 */
import { randomUUID } from 'node:crypto'
import type { Payload } from 'payload'
import { beforeAll, describe, expect, it, type MockInstance, vi } from 'vitest'
import { findPublic, type PublicCollection } from '@/lib/publicData'
import { loadReviewQueue } from '@/plugins/editorial/queues'
import { EDITORIAL_SKIP } from '@/plugins/editorial/types'
import { aLogin, type Doc, type Login, rest } from '../helpers/cmsRest'
import { elementAt } from '../helpers/elementAt'

const COLLECTIONS = ['blog', 'events', 'series', 'pages', 'workshops'] as const satisfies PublicCollection[]
const CHANGED = /inzwischen geändert/
const CHANGED_AFTER_SUBMIT = /nach dem Einreichen geändert/

let payload: Payload
let editor: Login
let reviewer: Login

beforeAll(async () => {
  const { getPayloadClient } = await import('@/lib/getPayload')
  payload = await getPayloadClient()
  const all = COLLECTIONS.flatMap((c) => ['create', 'read', 'update', 'delete'].map((a) => `${c}:${a}`))
  editor = await aLogin(payload, `read-editor-${randomUUID()}`, all)
  reviewer = await aLogin(payload, `read-reviewer-${randomUUID()}`, [...all, 'editorial:review'])
})

const content = (collection: PublicCollection, overrides: Record<string, unknown> = {}) => ({
  title: 'Gelesen',
  slug: `read-${randomUUID()}`,
  ...(collection === 'events' ? { date: '2027-03-01T17:00:00.000Z' } : {}),
  ...overrides,
})
const forged = () => ({
  reviewStatus: 'approved',
  reviewNote: 'Sieht gut aus',
  reviewedBy: reviewer.id,
  submittedAt: '2020-01-01T00:00:00.000Z',
})
/** Submitted by the editor, like the form's button does it. */
const aSubmission = async (collection: PublicCollection = 'blog', overrides = {}): Promise<Doc> => {
  const res = await rest(editor.token, 'POST', `/${collection}?depth=0`, {
    ...content(collection, overrides),
    _status: 'published',
  })
  expect(res.status).toBe(201)
  return newest(collection, res.body.doc?.id as number)
}
const aLiveDoc = async (collection: PublicCollection): Promise<Doc> =>
  (await payload.create({
    collection,
    data: { ...content(collection), ...forged(), _status: 'published' } as never,
    context: { [EDITORIAL_SKIP]: true },
    depth: 0,
  })) as unknown as Doc

const newest = async (collection: PublicCollection, id: number) =>
  (await payload.findByID({ collection, id, draft: true, depth: 0 })) as unknown as Doc
const online = async (collection: PublicCollection, id: number) =>
  (await findPublic({ collection, where: { id: { equals: id } }, depth: 0 })).docs[0] as unknown as Doc | undefined

/** The editor changes a document: the form's "Entwurf speichern" or, with `submit`, its main button. */
const change = (collection: PublicCollection, id: number, data: Record<string, unknown>, submit = false) =>
  submit
    ? rest(editor.token, 'PATCH', `/${collection}/${id}`, { ...data, _status: 'published' })
    : rest(editor.token, 'PATCH', `/${collection}/${id}?draft=true`, { ...data, _status: 'draft' })
const decide = (action: string, collection: string, id: number, version?: unknown, note?: string) =>
  rest(reviewer.token, 'POST', '/editorial/transition', { collection, id, action, version, note })

describe.each(COLLECTIONS)('review fields belong to reviewers (%s)', (collection) => {
  const PLAIN = { _status: 'draft', reviewStatus: 'draft', reviewNote: null, reviewedBy: null, submittedAt: null }
  const reviewFieldsOf = async (id: number) => {
    const doc = await newest(collection, id)
    return Object.fromEntries(Object.keys(PLAIN).map((k) => [k, doc[k] ?? null]))
  }

  it.each(['', '?draft=true'])('a draft an editor creates starts plain, whatever it claims (%s)', async (query) => {
    const res = await rest(editor.token, 'POST', `/${collection}${query}`, {
      ...content(collection),
      ...forged(),
      _status: 'draft',
    })

    expect(res.status).toBe(201)
    expect(await reviewFieldsOf(res.body.doc?.id as number)).toEqual(PLAIN)
  })

  it('submitting while creating still works, with the real date and no reviewer', async () => {
    const before = Date.now()
    const doc = await aSubmission(collection, forged())

    expect(await reviewFieldsOf(doc.id)).toMatchObject({
      reviewStatus: 'in_review',
      reviewedBy: null,
      reviewNote: null,
    })
    expect(Date.parse(String(doc.submittedAt))).toBeGreaterThanOrEqual(before)
    expect(await online(collection, doc.id)).toBeUndefined()
  })

  it.each([
    ['an editor', () => editor.token],
    ['a reviewer', () => reviewer.token],
  ])('a copy made by %s starts plain', async (_name, token) => {
    const original = await aLiveDoc(collection)

    const res = await rest(token(), 'POST', `/${collection}/${original.id}/duplicate`, {
      _status: 'draft',
      slug: `read-${randomUUID()}`,
    })

    expect(res.status).toBe(200)
    expect(await reviewFieldsOf(res.body.doc?.id as number)).toEqual(PLAIN)
  })

  it('a copy an editor makes ignores claims in the request', async () => {
    const original = await aLiveDoc(collection)

    const res = await rest(editor.token, 'POST', `/${collection}/${original.id}/duplicate`, {
      ...forged(),
      _status: 'draft',
      slug: `read-${randomUUID()}`,
    })

    expect(await reviewFieldsOf(res.body.doc?.id as number)).toEqual(PLAIN)
  })

  it.each(['single', 'bulk'])('an editor cannot change them on a draft (%s)', async (mode) => {
    const { body } = await rest(editor.token, 'POST', `/${collection}`, { ...content(collection), _status: 'draft' })
    const id = body.doc?.id as number

    const path = mode === 'single' ? `/${collection}/${id}` : `/${collection}?where[id][equals]=${id}`
    const res = await rest(editor.token, 'PATCH', `${path}${mode === 'single' ? '?' : '&'}draft=true`, forged())

    expect(res.status).toBe(200)
    expect(await reviewFieldsOf(id)).toEqual(PLAIN)
  })

  it('restoring an approved version over a draft does not bring its approval back', async () => {
    const doc = await aLiveDoc(collection)
    const { docs } = await payload.findVersions({ collection, where: { parent: { equals: doc.id } } })
    await change(collection, doc.id, { title: 'Entwurf' })

    await rest(editor.token, 'POST', `/${collection}/versions/${elementAt(docs, 0).id}`)

    expect(await newest(collection, doc.id)).toMatchObject({
      title: 'Gelesen',
      _status: 'draft',
      reviewStatus: 'draft',
    })
  })
})

describe('the publication date of a post', () => {
  const BACKDATED = '2020-01-01T00:00:00.000Z'

  it('is the editor’s wish until the approval, a copy starts without one, and approval stamps an empty one', async () => {
    const before = Date.now()
    const dated = await aSubmission('blog', { publishedAt: BACKDATED })
    const created = await aSubmission('blog')
    const live = await rest(reviewer.token, 'POST', '/blog?depth=0', {
      ...content('blog', { publishedAt: BACKDATED }),
      _status: 'published',
    })
    const copy = await rest(editor.token, 'POST', `/blog/${live.body.doc?.id}/duplicate`, {
      slug: `read-${randomUUID()}`,
    })

    expect(dated.publishedAt).toBe(BACKDATED)
    expect(await online('blog', dated.id)).toBeUndefined()
    expect(copy.status).toBe(200)
    expect((await newest('blog', copy.body.doc?.id as number)).publishedAt ?? null).toBeNull()

    await decide('approve', 'blog', created.id, created.updatedAt)
    const published = await online('blog', created.id)
    expect(Date.parse(String(published?.publishedAt))).toBeGreaterThanOrEqual(before)
  })

  it('can be set by a reviewer', async () => {
    const res = await rest(reviewer.token, 'POST', '/blog?depth=0', {
      ...content('blog', { publishedAt: BACKDATED }),
      _status: 'published',
    })

    expect((await online('blog', res.body.doc?.id as number))?.publishedAt).toBe(BACKDATED)
  })
})

describe('restoring an old version', () => {
  it('does not put a once submitted text back into review as if it was new', async () => {
    const doc = await aSubmission()
    const { docs } = await payload.findVersions({ collection: 'blog', where: { parent: { equals: doc.id } } })
    await decide('request-changes', 'blog', doc.id, doc.updatedAt, 'Bitte kürzen')

    await rest(editor.token, 'POST', `/blog/versions/${elementAt(docs, 0).id}`)

    expect(await newest('blog', doc.id)).toMatchObject({
      reviewStatus: 'changes_requested',
      reviewNote: 'Bitte kürzen',
      reviewedBy: reviewer.id,
    })
  })
})

describe('approving from the start page', () => {
  it.each(COLLECTIONS)('publishes the version the reviewer saw (%s)', async (collection) => {
    const doc = await aSubmission(collection)

    const res = await decide('approve', collection, doc.id, doc.updatedAt)

    expect(res.status).toBe(200)
    expect(await online(collection, doc.id)).toMatchObject({ title: 'Gelesen', reviewedBy: reviewer.id })
  })

  it.each([
    ['saved a draft', false],
    ['submitted again', true],
  ])('publishes nothing when the editor %s meanwhile', async (_name, submit) => {
    const doc = await aSubmission()
    await change('blog', doc.id, { title: 'Ungelesen' }, submit)

    const res = await decide('approve', 'blog', doc.id, doc.updatedAt)

    expect(res.status).toBe(409)
    expect(res.body.error).toMatch(CHANGED)
    expect(await online('blog', doc.id)).toBeUndefined()
    expect(await newest('blog', doc.id)).toMatchObject({ title: 'Ungelesen', reviewStatus: 'in_review' })
  })

  it('leaves the live version alone when a submitted change to it was changed again', async () => {
    const live = await aLiveDoc('blog')
    await change('blog', live.id, { title: 'Neu' }, true)
    const seen = await newest('blog', live.id)
    await change('blog', live.id, { title: 'Ungelesen' }, true)

    expect((await decide('approve', 'blog', live.id, seen.updatedAt)).status).toBe(409)
    expect((await online('blog', live.id))?.title).toBe('Gelesen')

    const fresh = await newest('blog', live.id)
    expect((await decide('approve', 'blog', live.id, fresh.updatedAt)).status).toBe(200)
    expect((await online('blog', live.id))?.title).toBe('Ungelesen')
  })

  it('notices a change saved in place of the same version (autosave)', async () => {
    const doc = await aSubmission()
    const autosave = (title: string) =>
      rest(editor.token, 'PATCH', `/blog/${doc.id}?draft=true&autosave=true`, { title, _status: 'published' })
    await autosave('Gesehen')
    const seen = await newest('blog', doc.id)
    await autosave('Ungelesen')

    expect((await decide('approve', 'blog', doc.id, seen.updatedAt)).status).toBe(409)
    expect(await online('blog', doc.id)).toBeUndefined()
  })

  it.each([undefined, '', 42, null])('is refused without a version (%s)', async (version) => {
    const doc = await aSubmission()

    expect((await decide('approve', 'blog', doc.id, version)).status).toBe(400)
    expect(await online('blog', doc.id)).toBeUndefined()
  })

  it('is refused once the document is no longer in review', async () => {
    const doc = await aSubmission()
    await decide('request-changes', 'blog', doc.id, doc.updatedAt, 'Bitte kürzen')
    const rejected = await newest('blog', doc.id)

    const res = await decide('approve', 'blog', doc.id, rejected.updatedAt)

    expect(res.status).toBe(409)
    expect(await online('blog', doc.id)).toBeUndefined()
  })

  it.each([
    ['before Payload loads the version', 'findVersions', 409],
    ['between loading and publishing', 'updateOne', 200],
  ] as const)('never publishes a save that arrives %s', async (_name, step, status) => {
    const doc = await aSubmission()
    // hold the approval at this database call until the editor's save is through
    const real = payload.db[step] as (args: unknown) => Promise<unknown>
    const spy = vi.spyOn(payload.db, step as never) as unknown as MockInstance<typeof real>
    spy.mockImplementationOnce(async (args) => {
      expect((await change('blog', doc.id, { title: 'Ungelesen' })).status).toBe(200)
      return real.call(payload.db, args)
    })

    const res = await decide('approve', 'blog', doc.id, doc.updatedAt)
    spy.mockRestore()

    expect(res.status).toBe(status)
    expect((await online('blog', doc.id))?.title).toBe(status === 200 ? 'Gelesen' : undefined)
  })

  it('still lets an editor approve nothing', async () => {
    const doc = await aSubmission()
    const body = { collection: 'blog', id: doc.id, action: 'approve', version: doc.updatedAt }

    expect((await rest(editor.token, 'POST', '/editorial/transition', body)).status).toBe(403)
  })
})

describe('a draft changed after it was submitted', () => {
  const inQueue = async (id: number) =>
    (await loadReviewQueue(payload, ['blog'], 'in_review', 500)).flatMap((g) => g.docs).find((d) => d.id === id)

  it('is marked in the queue and has to be opened first', async () => {
    const doc = await aSubmission()
    expect(await inQueue(doc.id)).toMatchObject({ version: doc.updatedAt, changedSinceSubmit: false })

    await change('blog', doc.id, { title: 'Ungelesen' })

    const card = await inQueue(doc.id)
    expect(card).toMatchObject({ title: 'Ungelesen', changedSinceSubmit: true })
    const res = await decide('approve', 'blog', doc.id, card?.version)
    expect(res.status).toBe(409)
    expect(res.body.error).toMatch(CHANGED_AFTER_SUBMIT)
    expect(await online('blog', doc.id)).toBeUndefined()
  })

  it('counts as submitted again after a new submission', async () => {
    const doc = await aSubmission()
    await change('blog', doc.id, { title: 'Zweiter Stand' })
    await change('blog', doc.id, { title: 'Dritter Stand' }, true)

    const card = await inQueue(doc.id)

    expect(card?.changedSinceSubmit).toBe(false)
    expect((await decide('approve', 'blog', doc.id, card?.version)).status).toBe(200)
    expect((await online('blog', doc.id))?.title).toBe('Dritter Stand')
  })

  it('is not marked when it was only moved to another folder', async () => {
    const doc = await aSubmission()
    const folder = (await payload.create({
      collection: 'payload-folders' as never,
      data: { name: `Ordner ${randomUUID()}` } as never,
    })) as unknown as Doc

    await rest(editor.token, 'PATCH', `/blog/${doc.id}?draft=true`, { folder: folder.id })

    expect(await newest('blog', doc.id)).toMatchObject({ folder: folder.id })
    expect((await inQueue(doc.id))?.changedSinceSubmit).toBe(false)
  })

  it('can be approved from the form, which shows it', async () => {
    const doc = await aSubmission()
    await change('blog', doc.id, { title: 'Neuer Stand' })
    const form = await newest('blog', doc.id)

    await rest(reviewer.token, 'PATCH', `/blog/${doc.id}`, { ...form, _status: 'published' })

    expect((await online('blog', doc.id))?.title).toBe('Neuer Stand')
  })
})

describe('the button in the form publishes what the form shows', () => {
  // The browser sends every field of the form, empty ones as null (an empty list as 0).
  const later = {
    blog: { title: 'Ungelesen', subtitle: 'Ungelesen', excerpt: 'Ungelesen', badge: 'Ungelesen' },
    workshops: { title: 'Ungelesen', makes: [{ title: 'Ungelesen' }] },
    pages: {
      title: 'Ungelesen',
      layout: [
        { blockType: 'sectionHeading', heading: 'Ungelesen', tag: 'Ungelesen' },
        { blockType: 'sectionHeading', heading: 'Ungelesen' },
      ],
    },
  }

  it.each(['blog', 'workshops', 'pages'] as const)('and nothing an editor saved meanwhile (%s)', async (collection) => {
    const layout = [{ blockType: 'sectionHeading', heading: 'Gelesen' }]
    const doc = await aSubmission(collection, collection === 'pages' ? { layout } : {})
    const { id: _id, ...form } = await newest(collection, doc.id)
    if (collection === 'workshops') form.makes = 0
    const change1: Record<string, unknown> = { ...later[collection] }
    if (collection === 'pages') {
      const row = elementAt(form.layout as Doc[], 0)
      change1.layout = later.pages.layout.map((b, i) => (i === 0 ? { ...b, id: row.id } : b))
    }
    expect((await change(collection, doc.id, change1)).status).toBe(200)

    const res = await rest(reviewer.token, 'PATCH', `/${collection}/${doc.id}`, { ...form, _status: 'published' })

    expect(res.status).toBe(200)
    const live = await online(collection, doc.id)
    expect(live?.title).toBe('Gelesen')
    expect(JSON.stringify(live)).not.toContain('Ungelesen')
  })
})

describe('rejecting', () => {
  it.each([
    ['a newer version', (v: unknown) => v, CHANGED],
    ['no version', () => undefined, /./],
  ])('changes nothing with %s', async (_name, version, message) => {
    const doc = await aSubmission()
    await change('blog', doc.id, { title: 'Ungelesen' }, true)

    const res = await decide('request-changes', 'blog', doc.id, version(doc.updatedAt), 'Bitte kürzen')

    expect([400, 409]).toContain(res.status)
    expect(res.body.error).toMatch(message)
    expect((await newest('blog', doc.id)).reviewStatus).toBe('in_review')
  })

  it('works on a draft that was changed after it was submitted', async () => {
    const doc = await aSubmission()
    await change('blog', doc.id, { title: 'Neuer Stand' })
    const seen = await newest('blog', doc.id)

    expect((await decide('request-changes', 'blog', doc.id, seen.updatedAt, 'Bitte kürzen')).status).toBe(200)
  })
})

describe('writes without a person', () => {
  it('seeds and scripts still set the review fields', async () => {
    const doc = await aLiveDoc('blog')

    expect(doc).toMatchObject({ _status: 'published', ...forged() })
  })
})
