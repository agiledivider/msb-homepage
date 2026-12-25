/**
 * Publishing several entries from a list doesn't skip the review (S2.16).
 *
 * Sends the requests of Payload's list view (PublishMany, EditMany) through the
 * real REST routes with real logins, on a throwaway SQLite DB; what is online is
 * checked the way a visitor sees it (`findPublic`). Every test uses its own documents.
 */
import { randomUUID } from 'node:crypto'
import type { Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'
import { findPublic, type PublicCollection } from '@/lib/publicData'
import { EDITORIAL_SKIP, REVIEW_FIELDS } from '@/plugins/editorial/types'
import { aLogin, type Doc, type Login, rest } from '../helpers/cmsRest'

const COLLECTIONS = ['blog', 'events', 'series', 'pages', 'workshops'] as const satisfies PublicCollection[]
const NOT_SUBMITTED = 'Noch nicht eingereicht'
const REJECTED = 'Abgelehnt'
const CHANGED = 'Nach dem Einreichen geändert'
const HOW = 'Du kannst jeden Eintrag öffnen und dort veröffentlichen.'

let payload: Payload
let editor: Login
let reviewer: Login

beforeAll(async () => {
  const { getPayloadClient } = await import('@/lib/getPayload')
  payload = await getPayloadClient()
  const all = COLLECTIONS.flatMap((c) => ['create', 'read', 'update', 'delete'].map((a) => `${c}:${a}`))
  editor = await aLogin(payload, `many-editor-${randomUUID()}`, all)
  reviewer = await aLogin(payload, `many-reviewer-${randomUUID()}`, [...all, 'editorial:review'])
})

const newest = async (collection: PublicCollection, id: number) =>
  (await payload.findByID({ collection, id, draft: true, depth: 0 })) as unknown as Doc
const online = async (collection: PublicCollection, id: number) =>
  (await findPublic({ collection, where: { id: { equals: id } }, depth: 0 })).docs[0] as unknown as Doc | undefined
const versionCount = async (collection: PublicCollection, id: number) =>
  (await payload.countVersions({ collection, where: { parent: { equals: id } } })).totalDocs

const content = (collection: PublicCollection, title: string) => ({
  title,
  slug: `many-${randomUUID()}`,
  ...(collection === 'events' ? { date: '2027-03-01T17:00:00.000Z' } : {}),
})
const create = async (collection: PublicCollection, title: string, _status: string) => {
  const res = await rest(editor.token, 'POST', `/${collection}?depth=0`, { ...content(collection, title), _status })
  expect(res.status).toBe(201)
  return res.body.doc?.id as number
}
const saveDraft = (collection: PublicCollection, id: number, title: string) =>
  rest(editor.token, 'PATCH', `/${collection}/${id}?draft=true`, { title, _status: 'draft' })

/** Every state an entry can be in, made the way people make it. Each returns the entry's id. */
const entry = {
  submitted: (c: PublicCollection, title: string) => create(c, title, 'published'),
  unsubmitted: (c: PublicCollection, title: string) => create(c, title, 'draft'),
  rejected: async (c: PublicCollection, title: string) => {
    const id = await create(c, title, 'published')
    const { updatedAt: version } = await newest(c, id)
    const decision = { collection: c, id, action: 'request-changes', version, note: 'Bitte kürzen' }
    expect((await rest(reviewer.token, 'POST', '/editorial/transition', decision)).status).toBe(200)
    return id
  },
  changed: async (c: PublicCollection, title: string) => {
    const id = await create(c, 'Eingereicht', 'published')
    await saveDraft(c, id, title)
    return id
  },
  live: async (c: PublicCollection, title: string) => {
    const doc = await payload.create({
      collection: c,
      data: { ...content(c, title), _status: 'published', reviewStatus: 'approved' } as never,
      context: { [EDITORIAL_SKIP]: true },
    })
    return doc.id as number
  },
  liveWithDraft: async (c: PublicCollection, title: string) => {
    const id = await entry.live(c, 'Online')
    await saveDraft(c, id, title)
    return id
  },
  liveWithSubmission: async (c: PublicCollection, title: string) => {
    const id = await entry.live(c, 'Online')
    await rest(editor.token, 'PATCH', `/${c}/${id}`, { title, _status: 'published' })
    return id
  },
}
type State = keyof typeof entry

const selected = (ids: number[], at: string) => ids.map((id, i) => `${at}[id][in][${i}]=${id}`).join('&')
/** "Veröffentlichen" above the list (PublishMany). */
const publishMany = (collection: PublicCollection, ids: number[], token = reviewer.token) =>
  rest(
    token,
    'PATCH',
    `/${collection}?where[and][0][_status][not_equals]=published&${selected(ids, 'where[and][1]')}&draft=true`,
    { _status: 'published' },
  )
/** "Bearbeiten" above the list, then "Änderungen veröffentlichen" (EditMany). */
const editAndPublish = (collection: PublicCollection, ids: number[], data: Record<string, unknown>) =>
  rest(reviewer.token, 'PATCH', `/${collection}?${selected(ids, 'where')}&draft=true`, {
    ...data,
    _status: 'published',
  })

const messages = (res: Awaited<ReturnType<typeof rest>>) => (res.body.errors ?? []).map((e) => e.message)

describe.each(COLLECTIONS)('a reviewer publishing from the list (%s)', (collection) => {
  it.each<State>(['submitted', 'liveWithSubmission'])('puts a submitted entry online (%s)', async (state) => {
    const id = await entry[state](collection, 'Neu')

    const res = await publishMany(collection, [id])

    expect(res.status).toBe(200)
    expect(await online(collection, id)).toMatchObject({
      title: 'Neu',
      reviewStatus: 'approved',
      reviewedBy: reviewer.id,
    })
  })

  it.each<[State, string, string | undefined]>([
    ['unsubmitted', NOT_SUBMITTED, undefined],
    ['rejected', REJECTED, undefined],
    ['changed', CHANGED, undefined],
    ['liveWithDraft', NOT_SUBMITTED, 'Online'],
  ])('leaves an entry exactly as it is and says why: %s', async (state, reason, liveTitle) => {
    const id = await entry[state](collection, 'Ungelesen')
    const [before, versions] = [await newest(collection, id), await versionCount(collection, id)]

    const publish = await publishMany(collection, [id])
    const edit = await editAndPublish(collection, [id], { title: 'Sammeländerung' })

    const text = `1 von 1 Einträgen nicht veröffentlicht. ${reason}: „Ungelesen“. ${HOW}`
    expect(publish).toMatchObject({ status: 400, body: { docs: [] } })
    expect(messages(publish)).toEqual([text])
    expect(edit).toMatchObject({ status: 400, body: { docs: [], message: text } })
    expect(await newest(collection, id)).toEqual(before)
    expect(await versionCount(collection, id)).toBe(versions)
    expect((await online(collection, id))?.title).toBe(liveTitle)
  })

  it('publishes the submitted entries of a mixed selection and names the others', async () => {
    const ids = {
      submitted: await entry.submitted(collection, 'Eins'),
      unsubmitted: await entry.unsubmitted(collection, 'Zwei'),
      rejected: await entry.rejected(collection, 'Drei'),
      changed: await entry.changed(collection, 'Vier'),
      liveWithDraft: await entry.liveWithDraft(collection, 'Fünf'),
    }

    const res = await publishMany(collection, Object.values(ids))

    expect(res.body.docs?.map((d) => d.id)).toEqual([ids.submitted])
    expect(res.body.message).toBe('4 von 5 Einträgen nicht veröffentlicht.')
    const [text, ...others] = messages(res)
    expect(others).toEqual([])
    expect(text).toMatch(/^Noch nicht eingereicht: „(Zwei“, „Fünf|Fünf“, „Zwei)“\. /)
    expect(text).toContain(`Abgelehnt: „Drei“. Nach dem Einreichen geändert: „Vier“. ${HOW}`)
    expect((await online(collection, ids.submitted))?.title).toBe('Eins')
    for (const id of [ids.unsubmitted, ids.rejected, ids.changed]) {
      expect(await online(collection, id)).toBeUndefined()
    }
    expect((await online(collection, ids.liveWithDraft))?.title).toBe('Online')
  })

  it('still edits and publishes live and submitted entries in bulk', async () => {
    const ids = [await entry.live(collection, 'Alt'), await entry.submitted(collection, 'Alt')]

    const res = await editAndPublish(collection, ids, { title: 'Neu' })

    expect(res.status).toBe(200)
    for (const id of ids) expect((await online(collection, id))?.title).toBe('Neu')
  })

  // Without the draft flag Payload would look at the live row, which knows nothing of the newer draft.
  it.each<State>(['changed', 'liveWithDraft'])(
    'looks at the newest version without the draft flag (%s)',
    async (state) => {
      const id = await entry[state](collection, 'Ungelesen')
      const [before, live] = [await newest(collection, id), await online(collection, id)]

      const res = await rest(reviewer.token, 'PATCH', `/${collection}?${selected([id], 'where')}`, {
        _status: 'published',
      })

      expect(res.status).toBe(400)
      expect(await newest(collection, id)).toEqual(before)
      expect(await online(collection, id)).toEqual(live)
    },
  )

  it('publishes a single unsubmitted entry from its own form', async () => {
    const id = await entry.unsubmitted(collection, 'Neu')

    const res = await rest(reviewer.token, 'PATCH', `/${collection}/${id}`, { title: 'Neu', _status: 'published' })

    expect(res.status).toBe(200)
    expect(await online(collection, id)).toMatchObject({ title: 'Neu', reviewStatus: 'approved' })
  })
})

describe('publishing from the list', () => {
  it('follows the same rule with "select all" over more than one page', async () => {
    const title = `Alle ${randomUUID()}`
    const submitted: number[] = []
    const others: number[] = []
    for (let i = 0; i < 12; i++) {
      submitted.push(await entry.submitted('blog', `${title} ${i}`))
      others.push(await entry.unsubmitted('blog', `${title} ${i}`))
    }
    const filter = `where[and][1][title][like]=${encodeURIComponent(title)}`

    const res = await rest(
      reviewer.token,
      'PATCH',
      `/blog?where[and][0][_status][not_equals]=published&${filter}&draft=true`,
      { _status: 'published' },
    )

    expect(res.body.docs?.map((d) => d.id).sort()).toEqual(submitted.sort())
    for (const id of submitted) expect(await online('blog', id)).toBeDefined()
    for (const id of others) expect(await online('blog', id)).toBeUndefined()
    // every one of them is named
    for (let i = 0; i < 12; i++) expect(messages(res)[0]).toContain(`„${title} ${i}“`)
  })

  it.each(['published', 'draft'])('cannot mark entries as submitted in bulk first (%s)', async (_status) => {
    const id = await entry.unsubmitted('blog', 'Ungelesen')
    const claim = { reviewStatus: 'in_review', submittedAt: new Date().toISOString(), _status }

    await rest(reviewer.token, 'PATCH', `/blog?${selected([id], 'where')}&draft=true`, claim)
    expect((await publishMany('blog', [id])).status).toBe(400)

    expect(await online('blog', id)).toBeUndefined()
    expect((await newest('blog', id)).reviewStatus).toBe('draft')
  })

  it('does not offer the review fields in the bulk edit form', () => {
    const fields = payload.collections.blog.config.fields.filter(
      (f) => 'name' in f && REVIEW_FIELDS.includes(f.name as never),
    )

    expect(fields).toHaveLength(REVIEW_FIELDS.length)
    for (const field of fields) expect(field.admin?.disableBulkEdit).toBe(true)
  })

  it('keeps Payload’s own errors beside ours', async () => {
    const left = await entry.unsubmitted('blog', 'Ungelesen')
    const live = await entry.live('blog', 'Online')

    const res = await editAndPublish('blog', [left, live], { title: '' })

    expect(res.body.docs).toEqual([])
    expect(messages(res)).toHaveLength(2)
    expect(messages(res)[0]).toContain('2 von 2 Einträgen nicht veröffentlicht. Noch nicht eingereicht: „Ungelesen“')
    expect((await online('blog', live))?.title).toBe('Online')
  })

  it('still lets an editor submit several drafts at once', async () => {
    const id = await entry.unsubmitted('blog', 'Neu')

    expect((await publishMany('blog', [id], editor.token)).status).toBe(200)

    expect(await online('blog', id)).toBeUndefined()
    expect((await newest('blog', id)).reviewStatus).toBe('in_review')
  })

  it('leaves other bulk changes by a reviewer alone', async () => {
    const id = await entry.unsubmitted('blog', 'Alt')

    const res = await rest(reviewer.token, 'PATCH', `/blog?${selected([id], 'where')}&draft=true`, {
      title: 'Neu',
      _status: 'draft',
    })

    expect(res.status).toBe(200)
    expect(await newest('blog', id)).toMatchObject({ title: 'Neu', _status: 'draft' })
  })

  it('does not bind scripts, which have no user', async () => {
    const id = await entry.unsubmitted('blog', 'Skript')

    await payload.update({
      collection: 'blog',
      where: { id: { equals: id } },
      data: { _status: 'published', reviewStatus: 'approved' },
      context: { [EDITORIAL_SKIP]: true },
    })

    expect((await online('blog', id))?.title).toBe('Skript')
  })
})
