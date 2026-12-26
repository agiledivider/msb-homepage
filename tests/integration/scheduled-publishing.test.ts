/**
 * Approved content goes online at its publication date by itself (S5.22).
 *
 * Real REST routes and logins on a throwaway SQLite DB; what is online is
 * checked the way a visitor sees it (`findPublic`). Every test uses its own
 * documents; the clock is moved with fake dates, the timer's job is called by hand.
 */
import { randomUUID } from 'node:crypto'
import type { Payload } from 'payload'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { GET as calendarFeed } from '@/app/(frontend)/events/calendar.ics/route'
import sitemap from '@/app/(frontend)/sitemap'
import { findPublic } from '@/lib/publicData'
import { resetSearchIndex, search } from '@/lib/search'
import { publishDue } from '@/plugins/editorial/publishDue'
import { loadOpenDrafts, loadReviewQueue } from '@/plugins/editorial/queues'
import { loadSchedules, SCHEDULES } from '@/plugins/editorial/schedule'
import { EDITORIAL_SKIP } from '@/plugins/editorial/types'
import { aLogin, type Doc, type Login, rest } from '../helpers/cmsRest'
import { elementAt } from '../helpers/elementAt'

const COLLECTIONS = ['blog', 'events', 'pages'] as const
type Collection = (typeof COLLECTIONS)[number]

const NOW = new Date('2027-01-01T12:00:00.000Z')
// close enough that the logins stay valid
const T = '2027-01-01T12:20:00.000Z'
const LATER = '2027-01-01T12:50:00.000Z'
const LONG_AGO = '2020-01-01T00:00:00.000Z'
const justAfter = (iso: string) => new Date(Date.parse(iso) + 30_000)

let payload: Payload
let editor: Login
let reviewer: Login

beforeAll(async () => {
  const { getPayloadClient } = await import('@/lib/getPayload')
  payload = await getPayloadClient()
  const all = COLLECTIONS.flatMap((c) => ['create', 'read', 'update', 'delete'].map((a) => `${c}:${a}`))
  vi.useFakeTimers({ toFake: ['Date'], now: NOW })
  editor = await aLogin(payload, `plan-editor-${randomUUID()}`, all)
  reviewer = await aLogin(payload, `plan-reviewer-${randomUUID()}`, [...all, 'editorial:review'])
})
/** Versions are told apart by their time of saving, so the faked clock has to move on with every request. */
const cms = async (...request: Parameters<typeof rest>) => {
  vi.setSystemTime(Date.now() + 1000)
  return rest(...request)
}
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW })
})
afterEach(async () => {
  await payload.delete({ collection: SCHEDULES, where: {} })
  vi.useRealTimers()
})

const online = async (collection: Collection, id: number) =>
  (await findPublic({ collection, where: { id: { equals: id } }, depth: 0 })).docs[0] as unknown as Doc | undefined
const newest = async (collection: Collection, id: number) =>
  (await payload.findByID({ collection, id, draft: true, depth: 0 })) as unknown as Doc
const versionCount = async (collection: Collection, id: number) =>
  (await payload.countVersions({ collection, where: { parent: { equals: id } } })).totalDocs
const planOf = async (collection: Collection, id: number) =>
  (await loadSchedules(payload)).find((p) => p.collection === collection && p.id === id)
/** The site at a later time, after the timer has run. */
const at = async (time: Date) => {
  vi.setSystemTime(time)
  return publishDue(payload, time)
}

const content = (collection: Collection, data: Record<string, unknown> = {}) => ({
  title: 'Alt',
  slug: `plan-${randomUUID()}`,
  ...(collection === 'events' ? { date: '2027-03-01T17:00:00.000Z' } : {}),
  ...data,
})
/** Online since long ago, like seeded or older content. */
const aLiveDoc = async (collection: Collection, data = {}): Promise<Doc> => {
  vi.setSystemTime(Date.now() + 1000)
  return (await payload.create({
    collection,
    data: {
      ...content(collection, { publishedAt: LONG_AGO, ...data }),
      _status: 'published',
      reviewStatus: 'approved',
    } as never,
    context: { [EDITORIAL_SKIP]: true },
    depth: 0,
  })) as unknown as Doc
}
/** The editor's main button on a new entry. */
const aSubmission = async (collection: Collection, data = {}): Promise<Doc> => {
  const res = await cms(editor.token, 'POST', `/${collection}?depth=0`, {
    ...content(collection, { title: 'Neu', publishedAt: T, ...data }),
    _status: 'published',
  })
  expect(res.status).toBe(201)
  return newest(collection, res.body.doc?.id as number)
}
/** The form's main button; `as` decides whether that submits or publishes. */
const press = (as: Login, collection: Collection, id: number, data: Record<string, unknown>) =>
  cms(as.token, 'PATCH', `/${collection}/${id}`, { ...data, _status: 'published' })
const saveDraft = (as: Login, collection: Collection, id: number, data: Record<string, unknown>) =>
  cms(as.token, 'PATCH', `/${collection}/${id}?draft=true`, { ...data, _status: 'draft' })
const transition = (as: Login, collection: Collection, id: number, action: string, more = {}) =>
  cms(as.token, 'POST', '/editorial/transition', { collection, id, action, ...more })
/** "Freigeben" on the start page. */
const approve = async (collection: Collection, id: number) => {
  const res = await transition(reviewer, collection, id, 'approve', {
    version: (await newest(collection, id)).updatedAt,
  })
  expect(res.status).toBe(200)
}
const aPlanned = async (collection: Collection, data = {}): Promise<Doc> => {
  const { id } = await aSubmission(collection, data)
  await approve(collection, id)
  return newest(collection, id)
}
/** Online with an approved change that waits for its time. */
const aPlannedChange = async (collection: Collection, live = {}): Promise<Doc> => {
  const doc = await aLiveDoc(collection, live)
  await press(reviewer, collection, doc.id, { title: 'Neu', publishedAt: T })
  return doc
}

describe.each(COLLECTIONS)('an approved entry with a date ahead (%s)', (collection) => {
  it('goes online at that time and not before', async () => {
    const { id } = await aSubmission(collection)
    await approve(collection, id)

    expect(await newest(collection, id)).toMatchObject({ _status: 'draft', reviewStatus: 'approved' })
    expect(await planOf(collection, id)).toMatchObject({ title: 'Neu', publishAt: T, replacesLive: false })
    await at(new Date(Date.parse(T) - 1000))
    expect(await online(collection, id)).toBeUndefined()

    await at(new Date(T))
    expect(await online(collection, id)).toMatchObject({ title: 'Neu', publishedAt: T, reviewedBy: reviewer.id })
    expect(await newest(collection, id)).toMatchObject({ title: 'Neu', _status: 'published' })
    expect(await planOf(collection, id)).toBeUndefined()
  })

  it('is planned as well when a reviewer creates it or presses the button in the form', async () => {
    const created = await cms(reviewer.token, 'POST', `/${collection}?depth=0`, {
      ...content(collection, { publishedAt: T }),
      _status: 'published',
    })
    const submitted = await aSubmission(collection)
    await press(reviewer, collection, submitted.id, { publishedAt: T })

    for (const id of [created.body.doc?.id as number, submitted.id]) {
      expect(await online(collection, id)).toBeUndefined()
      await vi.waitFor(async () => expect(await planOf(collection, id)).toMatchObject({ publishAt: T }))
    }
  })

  it('keeps the live version until its time, then replaces it', async () => {
    const { id } = await aPlannedChange(collection)

    expect(await planOf(collection, id)).toMatchObject({ title: 'Neu', replacesLive: true })
    expect(await online(collection, id)).toMatchObject({ title: 'Alt', publishedAt: LONG_AGO })

    await at(justAfter(T))
    expect(await online(collection, id)).toMatchObject({ title: 'Neu', publishedAt: LONG_AGO })
  })

  it('goes online at once without a date or with a past one', async () => {
    const none = await aSubmission(collection, { publishedAt: null })
    const past = await aSubmission(collection, { publishedAt: LONG_AGO })
    await approve(collection, none.id)
    await approve(collection, past.id)

    expect(await online(collection, none.id)).toBeDefined()
    expect(await online(collection, past.id)).toMatchObject({ publishedAt: LONG_AGO })
    expect(await planOf(collection, none.id)).toBeUndefined()
  })
})

describe('content nobody approved', () => {
  it.each(['submitted', 'draft', 'rejected'])('never goes online by its date (%s)', async (state) => {
    const { id } = await aSubmission('blog')
    if (state === 'draft') await saveDraft(editor, 'blog', id, { title: 'Weiter' })
    if (state === 'rejected') {
      const { updatedAt: version } = await newest('blog', id)
      await transition(reviewer, 'blog', id, 'request-changes', { version, note: 'Bitte kürzen' })
    }

    await at(justAfter(T))

    expect(await online('blog', id)).toBeUndefined()
  })

  it('an incomplete entry cannot be planned', async () => {
    const res = await cms(editor.token, 'POST', '/events?draft=true&depth=0', { title: 'Ohne Tag', _status: 'draft' })
    const id = res.body.doc?.id as number

    expect((await press(reviewer, 'events', id, { publishedAt: T })).status).toBe(400)
    expect(await planOf('events', id)).toBeUndefined()
  })

  it('an editor cannot plan, change or cancel anything over REST', async () => {
    const { id } = await aPlanned('blog')
    const { body } = await cms(editor.token, 'GET', `/${SCHEDULES}?where[docId][equals]=${id}`)
    const plan = elementAt(body.docs as Doc[], 0)
    expect(plan).toMatchObject({ publishAt: T })

    const row = { docCollection: 'blog', docId: 1, version: 1, publishAt: LONG_AGO }
    const results = [
      await cms(editor.token, 'POST', `/${SCHEDULES}`, row),
      await cms(reviewer.token, 'PATCH', `/${SCHEDULES}/${plan.id}`, { publishAt: LONG_AGO }),
      await cms(editor.token, 'DELETE', `/${SCHEDULES}/${plan.id}`),
      await transition(editor, 'blog', id, 'cancel-schedule'),
    ]
    const claim = { publishedAt: LONG_AGO, reviewStatus: 'approved' }
    await saveDraft(editor, 'blog', id, claim)
    await press(editor, 'blog', id, claim)

    expect(results.map((r) => r.status)).toEqual([403, 403, 403, 403])
    expect(await planOf('blog', id)).toMatchObject({ publishAt: T })
    await at(new Date(Date.parse(T) - 1000))
    expect(await online('blog', id)).toBeUndefined()
  })
})

describe('a change after the approval', () => {
  it.each(['new', 'live'])('waits as the newest draft while the approved version goes online (%s)', async (kind) => {
    const { id } = kind === 'new' ? await aPlanned('pages') : await aPlannedChange('pages')
    await press(editor, 'pages', id, { title: 'Später', layout: [{ blockType: 'sectionHeading', heading: 'Neu' }] })
    const waiting = await newest('pages', id)
    expect(waiting).toMatchObject({ reviewStatus: 'in_review', lastEditedBy: editor.id })

    await at(justAfter(T))

    expect(await online('pages', id)).toMatchObject({ title: 'Neu' })
    expect(await newest('pages', id)).toEqual(waiting)
    const queue = (await loadReviewQueue(payload, ['pages'], 'in_review', 500)).flatMap((g) => g.docs)
    expect(queue).toContainEqual(expect.objectContaining({ id, title: 'Später', version: waiting.updatedAt }))

    await approve('pages', id)
    expect(await online('pages', id)).toMatchObject({ title: 'Später' })
  })

  it('replaces the plan once it is approved too', async () => {
    const { id } = await aPlanned('blog')
    await press(editor, 'blog', id, { title: 'Zweite', publishedAt: LATER })
    expect(await planOf('blog', id)).toMatchObject({ title: 'Neu', publishAt: T })
    await approve('blog', id)

    expect(await planOf('blog', id)).toMatchObject({ title: 'Zweite', publishAt: LATER })
    await at(justAfter(T))
    expect(await online('blog', id)).toBeUndefined()
    await at(justAfter(LATER))
    expect(await online('blog', id)).toMatchObject({ title: 'Zweite' })
  })

  it('goes online at once, and the plan is gone, when a reviewer clears the date', async () => {
    const { id } = await aPlannedChange('blog')

    await press(reviewer, 'blog', id, { title: 'Sofort', publishedAt: null })

    expect(await online('blog', id)).toMatchObject({ title: 'Sofort', publishedAt: LONG_AGO })
    expect(await at(justAfter(T))).toBe(0)
    expect(await online('blog', id)).toMatchObject({ title: 'Sofort' })
  })

  it('keeps the plan when only the folder changes', async () => {
    const { id } = await aPlanned('pages')
    const data = { name: `Ordner ${randomUUID()}` }
    const folder = (await payload.create({ collection: 'payload-folders' as never, data: data as never })) as Doc
    await cms(editor.token, 'PATCH', `/pages/${id}`, { folder: folder.id })

    expect(await newest('pages', id)).toMatchObject({ reviewStatus: 'approved', folder: folder.id })
    await at(justAfter(T))
    expect(await online('pages', id)).toMatchObject({ title: 'Neu', folder: folder.id })
    expect(await newest('pages', id)).toMatchObject({ _status: 'published' })
  })

  it('keeps the plan when a live entry with one is moved from the list', async () => {
    const { id } = await aPlannedChange('pages')
    const data = { name: `Ordner ${randomUUID()}` }
    const folder = (await payload.create({ collection: 'payload-folders' as never, data: data as never })) as Doc
    await cms(reviewer.token, 'PATCH', `/pages?where[id][equals]=${id}`, { folder: folder.id })
    expect(await online('pages', id)).toMatchObject({ title: 'Alt', folder: folder.id })

    await at(justAfter(T))

    expect(await online('pages', id)).toMatchObject({ title: 'Neu', folder: folder.id })
    expect(await newest('pages', id)).toMatchObject({ title: 'Neu', _status: 'published' })
  })
})

describe('a plan that is given up', () => {
  it('stays given up when a form that was open before saves a draft', async () => {
    const { id } = await aPlanned('blog')
    const { id: _id, ...form } = await newest('blog', id)
    await transition(reviewer, 'blog', id, 'cancel-schedule')

    await saveDraft(reviewer, 'blog', id, { ...form, title: 'Weiter' })

    expect(await newest('blog', id)).toMatchObject({ title: 'Weiter', reviewStatus: 'draft' })
    expect(await planOf('blog', id)).toBeUndefined()
  })

  it.each(['new', 'live'])('leaves an ordinary draft (%s)', async (kind) => {
    const { id } = kind === 'new' ? await aPlanned('blog') : await aPlannedChange('blog')

    expect((await transition(reviewer, 'blog', id, 'cancel-schedule')).status).toBe(200)

    expect(await planOf('blog', id)).toBeUndefined()
    expect(await newest('blog', id)).toMatchObject({ title: 'Neu', _status: 'draft', reviewStatus: 'draft' })
    expect((await loadOpenDrafts(payload, ['blog'], 500)).map((d) => d.id)).toContain(id)
    await at(justAfter(T))
    expect((await online('blog', id))?.title).toBe(kind === 'new' ? undefined : 'Alt')
    expect((await transition(reviewer, 'blog', id, 'cancel-schedule')).status).toBe(409)
  })

  it('leaves a newer draft alone', async () => {
    const { id } = await aPlanned('blog')
    await press(editor, 'blog', id, { title: 'Später' })
    const waiting = await newest('blog', id)

    await transition(reviewer, 'blog', id, 'cancel-schedule')

    expect(await newest('blog', id)).toEqual(waiting)
  })

  it('is gone when the entry is deleted', async () => {
    const { id } = await aPlanned('blog')

    expect((await cms(reviewer.token, 'DELETE', `/blog/${id}`)).status).toBe(200)

    expect(await planOf('blog', id)).toBeUndefined()
  })

  it('is gone when the entry is taken offline', async () => {
    const { id } = await aPlannedChange('blog')

    const res = await cms(reviewer.token, 'PATCH', `/blog/${id}?unpublishAllLocales=true`, { _status: 'draft' })

    expect(res.status).toBe(200)
    expect(await planOf('blog', id)).toBeUndefined()
    await at(justAfter(T))
    expect(await online('blog', id)).toBeUndefined()
  })
})

describe('the timer', () => {
  it('catches up on what came due while the site was down', async () => {
    const [first, second] = [await aPlanned('blog'), await aPlanned('events', { publishedAt: LATER })]

    expect(await at(new Date('2027-02-01T00:00:00.000Z'))).toBe(2)

    expect(await online('blog', first.id)).toMatchObject({ publishedAt: T })
    expect(await online('events', second.id)).toMatchObject({ publishedAt: LATER })
  })

  it('writes nothing on a second run', async () => {
    const { id } = await aPlanned('blog')
    await at(justAfter(T))
    const [doc, versions] = [await online('blog', id), await versionCount('blog', id)]

    expect(await at(justAfter(LATER))).toBe(0)

    expect(await online('blog', id)).toEqual(doc)
    expect(await versionCount('blog', id)).toBe(versions)
  })

  it('finishes what a crash left half done, without touching the waiting draft', async () => {
    const { id } = await aPlannedChange('blog')
    await saveDraft(editor, 'blog', id, { title: 'Später' })
    const waiting = await newest('blog', id)
    const crash = vi.spyOn(payload, 'delete').mockRejectedValueOnce(new Error('crash'))
    expect(await at(justAfter(T))).toBe(0)
    crash.mockRestore()
    expect(await planOf('blog', id)).toMatchObject({ problem: 'failed' })

    expect(await at(justAfter(T))).toBe(1)

    expect(await online('blog', id)).toMatchObject({ title: 'Neu', publishedAt: LONG_AGO })
    expect(await newest('blog', id)).toEqual(waiting)
    expect(await planOf('blog', id)).toBeUndefined()
  })

  it('publishes the others when one fails, says so and tries that one again', async () => {
    const [bad, good] = [await aPlanned('blog'), await aPlanned('events', { publishedAt: LATER })]
    const broken = vi.spyOn(payload.db, 'updateOne').mockRejectedValueOnce(new Error('disk full'))
    const log = vi.spyOn(payload.logger, 'error').mockReturnValue(undefined)

    expect(await at(justAfter(LATER))).toBe(1)
    expect(log).toHaveBeenCalledOnce()
    broken.mockRestore()
    log.mockRestore()

    expect(await online('events', good.id)).toBeDefined()
    expect(await planOf('blog', bad.id)).toMatchObject({ problem: 'failed' })
    expect(await at(justAfter(LATER))).toBe(1)
    expect(await online('blog', bad.id)).toBeDefined()
  })

  it('publishes nothing else when the approved version is gone, and shows that', async () => {
    const { id, updatedAt } = await aPlannedChange('blog').then((d) => newest('blog', d.id))
    await saveDraft(editor, 'blog', id, { title: 'Ungeprüft' })
    await payload.db.deleteVersions({
      collection: 'blog',
      where: { and: [{ parent: { equals: id } }, { updatedAt: { equals: updatedAt } }] },
    })
    const log = vi.spyOn(payload.logger, 'error').mockReturnValue(undefined)

    expect(await at(justAfter(T))).toBe(0)
    expect(await at(justAfter(LATER))).toBe(0)

    expect(log).toHaveBeenCalledOnce()
    log.mockRestore()
    expect(await online('blog', id)).toMatchObject({ title: 'Alt' })
    expect(await planOf('blog', id)).toMatchObject({ title: 'Ungeprüft', problem: 'missing' })
    // a new approval repairs it
    await press(reviewer, 'blog', id, { title: 'Neu geprüft', publishedAt: '2027-02-01T00:00:00.000Z' })
    expect(await planOf('blog', id)).toMatchObject({ title: 'Neu geprüft', problem: null })
  })
})

describe('publishing several entries from the list', () => {
  const publishMany = (ids: number[], data = {}) =>
    cms(
      reviewer.token,
      'PATCH',
      `/blog?${ids.map((id, i) => `where[id][in][${i}]=${id}`).join('&')}&draft=true&depth=0`,
      { ...data, _status: 'published' },
    )

  it('plans those with a date ahead, publishes the others and still names the refused', async () => {
    const [now, later, unread] = [
      await aSubmission('blog', { publishedAt: null }),
      await aSubmission('blog'),
      await aSubmission('blog', { title: 'Ungelesen' }),
    ]
    await saveDraft(editor, 'blog', unread.id, { title: 'Ungelesen!' })

    const res = await publishMany([now.id, later.id, unread.id])

    expect(res.status).toBe(200)
    expect(res.body.docs?.map((d) => d.id).sort()).toEqual([now.id, later.id].sort())
    expect(res.body.errors?.map((e) => e.message).join()).toContain('Nach dem Einreichen geändert: „Ungelesen!“')
    expect(await online('blog', now.id)).toBeDefined()
    expect(await online('blog', later.id)).toBeUndefined()
    expect(await planOf('blog', later.id)).toMatchObject({ publishAt: T })
    expect(await planOf('blog', unread.id)).toBeUndefined()
  })

  it('says how many are planned', async () => {
    const ids = [(await aSubmission('blog', { publishedAt: null })).id, (await aSubmission('blog')).id]

    expect((await publishMany(ids)).body.message).toBe('1 veröffentlicht, 1 eingeplant.')
  })

  it('plans them all when the date is set in the bulk edit', async () => {
    const ids = [(await aSubmission('blog')).id, (await aSubmission('blog', { publishedAt: null })).id]

    await publishMany(ids, { publishedAt: LATER })

    for (const id of ids) {
      expect(await online('blog', id)).toBeUndefined()
      expect(await planOf('blog', id)).toMatchObject({ publishAt: LATER })
    }
  })

  it('leaves out what is planned already', async () => {
    const { id } = await aPlanned('blog')

    expect((await publishMany([id])).body.errors?.[0]?.message).toContain('Schon eingeplant: „Neu“')
    expect(await planOf('blog', id)).toMatchObject({ publishAt: T })
  })
})

describe('the date of a post', () => {
  it('is the planned time for a new post, and the list sorts by it', async () => {
    const word = randomUUID()
    const [planned, sooner] = [
      await aPlanned('blog', { subtitle: word }),
      await aSubmission('blog', { subtitle: word }),
    ]
    await press(reviewer, 'blog', sooner.id, { publishedAt: '2027-01-01T12:10:00.000Z' })
    await at(justAfter(T))

    const { docs } = await findPublic({
      collection: 'blog',
      where: { subtitle: { equals: word } },
      sort: '-publishedAt',
    })

    expect(docs.map((d) => d.id)).toEqual([planned.id, sooner.id])
  })

  it('stays when a draft made from a planned correction is approved later', async () => {
    const { id } = await aPlannedChange('blog')
    await press(editor, 'blog', id, { title: 'Später', publishedAt: T })
    await at(justAfter(T))

    await approve('blog', id)

    expect(await online('blog', id)).toMatchObject({ title: 'Später', publishedAt: LONG_AGO })
  })

  it('stays when a correction is only approved after its time', async () => {
    const { id } = await aLiveDoc('blog')
    await press(editor, 'blog', id, { title: 'Neu', publishedAt: T })
    vi.setSystemTime(justAfter(T))

    await approve('blog', id)

    expect(await online('blog', id)).toMatchObject({ title: 'Neu', publishedAt: LONG_AGO })
  })

  it('can still be set to another day by a reviewer', async () => {
    const { id } = await aLiveDoc('blog')

    await press(reviewer, 'blog', id, { publishedAt: '2021-05-05T10:00:00.000Z' })

    expect(await online('blog', id)).toMatchObject({ publishedAt: '2021-05-05T10:00:00.000Z' })
  })
})

describe('before its time, a visitor finds no trace', () => {
  const anonymous = (path: string) => cms('', 'GET', path)

  it('on REST, in the search, the sitemap and the calendar', async () => {
    const word = `Wurbelbohrer${randomUUID().slice(0, 8)}`
    const entries = [
      ['blog', await aPlanned('blog', { title: word })],
      ['events', await aPlanned('events', { title: word })],
      ['pages', await aPlanned('pages', { title: word })],
    ] as const
    const traces = async () => {
      resetSearchIndex()
      const found = await Promise.all(
        entries.flatMap(([collection, { id }]) =>
          ['', '&draft=true'].map((q) => anonymous(`/${collection}?where[id][equals]=${id}${q}`)),
        ),
      )
      return {
        rest: found.flatMap((r) => r.body.docs ?? []).length,
        search: (await search(word)).hits.length,
        sitemap: (await sitemap()).filter(({ url }) => entries.some(([, d]) => url.endsWith(`/${d.slug}`))).length,
        calendar: (await (await calendarFeed()).text()).includes(word),
      }
    }

    expect(await traces()).toEqual({ rest: 0, search: 0, sitemap: 0, calendar: false })
    expect((await anonymous(`/${SCHEDULES}`)).status).toBe(403)
    await at(justAfter(T))
    expect(await traces()).toMatchObject({ search: 3, sitemap: 3, calendar: true })
  })
})

describe('who publishes without a review', () => {
  it('is online at once: posts with a date ahead that are live already, seeds, series', async () => {
    const { id } = await aLiveDoc('blog', { publishedAt: T })

    expect(await online('blog', id)).toMatchObject({ publishedAt: T })
    expect(await planOf('blog', id)).toBeUndefined()
  })
})

describe('restoring an old version', () => {
  it('does not put a version online whose date is still ahead', async () => {
    const { id } = await aLiveDoc('blog', { publishedAt: T })
    const { docs } = await payload.findVersions({ collection: 'blog', where: { parent: { equals: id } } })
    await press(reviewer, 'blog', id, { title: 'Neu', publishedAt: '2021-05-05T10:00:00.000Z' })

    const res = await cms(reviewer.token, 'POST', `/blog/versions/${elementAt(docs, 0).id}`)

    expect(res.status).toBe(409)
    expect(await online('blog', id)).toMatchObject({ title: 'Neu' })
  })
})
