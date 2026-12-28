/**
 * S5.47: editors pin a blog post or an event in the start-page carousel. The
 * pins sit in the hero settings, which every test sets itself. Dates in 2031
 * keep the entries off the real calendar.
 */
import { randomUUID } from 'node:crypto'
import type { Payload } from 'payload'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/headers', () => ({ draftMode: async () => ({ isEnabled: false }) }))

import type { Face } from '@/blocks/Hero/Component'
import { HeroPreview } from '@/components/HeroPreview'
import { startOfTodayBerlin } from '@/lib/eventTime'
import { heroContent } from '@/lib/heroContent'
import { latestPosts } from '@/lib/latestPosts'
import { heroFaces } from '@/lib/mappers'
import { startPageEvents } from '@/lib/startPageEvents'
import type { Blog, Event, HeroSetting } from '@/payload-types'
import { aLogin, type Doc, rest } from '../helpers/cmsRest'
import { aNewDraft, anEntry } from '../helpers/entries'

const NOW = new Date('2031-03-10T15:00:00.000Z')
const SINCE = startOfTodayBerlin(NOW).toISOString()
const day = (d: string) => `${d}T12:00:00.000Z`
const NO_PINS = { pinnedPost: null, pinnedPostUntil: null, pinnedEvent: null }

let payload: Payload
let editor: string
// What the carousel picks by itself, and an entry of each kind further back.
let newestPost: number
let olderPost: number
let nextEvent: number
let laterEvent: number

const aPost = (data: Partial<Blog> = {}, options = {}) =>
  anEntry('blog', { publishedAt: day('2030-06-01'), ...data }, options)
const anEvent = (data: Partial<Event> = {}, options = {}) =>
  anEntry('events', { date: day('2031-05-01'), ...data }, options)
const pin = (data: Partial<HeroSetting>) =>
  payload.updateGlobal({ slug: 'heroSettings', data: { ...NO_PINS, ...data } as never })
const shown = async (since = SINCE) => {
  const { post, event } = await heroContent(since)
  return { post: post?.id, event: event?.id }
}

beforeAll(async () => {
  const { getPayloadClient } = await import('@/lib/getPayload')
  payload = await getPayloadClient()
  newestPost = await aPost({ publishedAt: day('2031-03-01') })
  olderPost = await aPost({ publishedAt: day('2030-01-01') })
  nextEvent = await anEvent({ date: day('2031-03-11') })
  laterEvent = await anEvent({ date: day('2031-04-20') })
  editor = (await aLogin(payload, `pin-editor-${randomUUID()}`, ['blog:read', 'events:read'])).token
})
beforeEach(async () => {
  await pin({})
})
afterEach(() => {
  vi.useRealTimers()
})

describe('the carousel', () => {
  it('shows what is pinned, and picks by itself again once it is unpinned', async () => {
    expect(await shown()).toEqual({ post: newestPost, event: nextEvent })
    await pin({ pinnedPost: olderPost })
    expect(await shown()).toEqual({ post: olderPost, event: nextEvent })
    await pin({ pinnedEvent: laterEvent })
    expect(await shown()).toEqual({ post: newestPost, event: laterEvent })
    await pin({})
    expect(await shown()).toEqual({ post: newestPost, event: nextEvent })
  })

  it('shows a pinned entry that is otherwise kept out of the carousel', async () => {
    const post = await aPost({ hideFromHero: true })
    const event = await anEvent({ hideFromHero: true })
    await pin({ pinnedPost: post, pinnedEvent: event })
    expect(await shown()).toEqual({ post, event })
  })

  it('says "tip" on a pinned event only: it needn\'t be the next one', async () => {
    const label = async () => heroFaces({} as HeroSetting, await heroContent(SINCE))[2]?.eyebrow
    expect(await label()).toBe('◆ NÄCHSTER TERMIN · EVENT')
    await pin({ pinnedEvent: laterEvent })
    expect(await label()).toBe('◆ TERMIN-TIPP · EVENT')
  })

  it('leaves the photo line and the event list as they are', async () => {
    const lists = async () => [await latestPosts(), await startPageEvents(SINCE)]
    const before = await lists()
    await pin({ pinnedPost: olderPost, pinnedEvent: laterEvent })
    expect(await lists()).toEqual(before)
  })

  it('keeps a pinned event for its whole day in Berlin, and no longer', async () => {
    const event = await anEvent({ date: day('2031-03-10') })
    await anEvent({ date: day('2031-03-10') })
    await pin({ pinnedEvent: event })
    const at = (iso: string) => shown(startOfTodayBerlin(new Date(iso)).toISOString())
    expect((await at('2031-03-10T22:59:00.000Z')).event).toBe(event)
    expect((await at('2031-03-10T23:00:00.000Z')).event).toBe(nextEvent)
    await payload.delete({ collection: 'events', where: { date: { equals: day('2031-03-10') } } })
  })

  it.each([
    ['yesterday', '2031-03-09', false],
    ['today', '2031-03-10', true],
    ['tomorrow', '2031-03-11', true],
  ])('with a post pinned until %s', async (_name, until, stays) => {
    await pin({ pinnedPost: olderPost, pinnedPostUntil: day(until) })
    expect((await shown()).post).toBe(stays ? olderPost : newestPost)
  })

  it('does not hand the end date on to the next pinned post', async () => {
    await pin({ pinnedPost: olderPost, pinnedPostUntil: day('2031-03-01') })
    await payload.updateGlobal({ slug: 'heroSettings', data: { pinnedPost: null } })
    await payload.updateGlobal({ slug: 'heroSettings', data: { pinnedPost: olderPost } })
    expect((await shown()).post).toBe(olderPost)
  })

  it.each([
    ['a draft', () => aPost({}, { draft: true }), () => anEvent({}, { draft: true })],
    ['not approved', () => aPost({ reviewStatus: 'in_review' }), () => anEvent({ reviewStatus: 'in_review' })],
    ['cancelled (events only)', () => newestPost, () => anEvent({ cancelled: true })],
  ])('picks by itself while the pinned entry is %s', async (_name, post, event) => {
    await pin({ pinnedPost: await post(), pinnedEvent: await event() })
    expect(await shown()).toEqual({ post: newestPost, event: nextEvent })
  })

  it('picks by itself after the pinned entry was deleted', async () => {
    const post = await aPost()
    const event = await anEvent()
    await pin({ pinnedPost: post, pinnedEvent: event })
    await payload.delete({ collection: 'blog', id: post })
    await payload.delete({ collection: 'events', id: event })
    expect(await shown()).toEqual({ post: newestPost, event: nextEvent })
  })

  it('shows the live version of a pinned post, not its newer draft', async () => {
    const post = await aPost({ title: 'Online' })
    await aNewDraft('blog', post, { title: 'GEHEIM' })
    await pin({ pinnedPost: post })
    expect((await heroContent(SINCE)).post).toMatchObject({ id: post, title: 'Online' })
  })
})

describe('the hero preview', () => {
  const headlines = async (edited: Parameters<typeof HeroPreview>[0]['edited']) => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW })
    const main = await HeroPreview({ edited, draftGlobal: false, bare: true, mobileSrc: '' })
    const { faces } = (main.props as { children: { props: { faces: Face[] } } }).children.props
    return faces.slice(1).map((f) => f.headline)
  }
  const post = async (id: number) => payload.findByID({ collection: 'blog', id })
  const event = async (id: number) => payload.findByID({ collection: 'events', id })

  it('of the hero settings shows the pins, like the start page', async () => {
    await pin({ pinnedPost: olderPost, pinnedEvent: laterEvent })
    expect(await headlines({ collection: 'hero' })).toEqual([
      (await post(olderPost)).title,
      (await event(laterEvent)).title,
    ])
  })

  it('leaves out what is kept out of the carousel, like the start page', async () => {
    const hidden = await aPost({ publishedAt: day('2031-03-09'), hideFromHero: true })
    expect(await headlines({ collection: 'hero' })).toEqual([
      (await post(newestPost)).title,
      (await event(nextEvent)).title,
    ])
    await payload.delete({ collection: 'blog', id: hidden })
  })

  it('of an entry shows this entry in its place, whatever is pinned', async () => {
    await pin({ pinnedPost: olderPost, pinnedEvent: laterEvent })
    expect(await headlines({ collection: 'blog', doc: await post(newestPost) })).toEqual([
      (await post(newestPost)).title,
      (await event(laterEvent)).title,
    ])
    expect(await headlines({ collection: 'events', doc: await event(nextEvent) })).toEqual([
      (await post(olderPost)).title,
      (await event(nextEvent)).title,
    ])
  })
})

describe('the page in the CMS', () => {
  it('takes effect on saving, for any editor', async () => {
    const { status } = await rest(editor, 'POST', '/globals/heroSettings', { pinnedPost: olderPost })
    expect(status).toBe(200)
    expect((await shown()).post).toBe(olderPost)
  })

  it('saves the other fields although a pin has expired', async () => {
    const event = await anEvent({ date: day('2020-01-01') })
    const post = await aPost({}, { draft: true })
    await pin({ pinnedPost: post, pinnedEvent: event })
    const { status } = await rest(editor, 'POST', '/globals/heroSettings', {
      pinnedPost: post,
      pinnedEvent: event,
      badge: 'NEU',
    })
    expect(status).toBe(200)
  })

  it('tells visitors nothing about the pins', async () => {
    const post = await aPost({ title: 'GEHEIM' }, { draft: true })
    await pin({ pinnedPost: post, pinnedEvent: laterEvent, pinnedPostUntil: day('2031-03-11') })
    const { status, body } = await rest('', 'GET', '/globals/heroSettings?depth=3&draft=true')
    expect(status).toBe(200)
    expect(body.headline).toBeTruthy()
    expect(JSON.stringify(body)).not.toMatch(/GEHEIM|pinned/)
  })

  it('offers only what can take effect', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW })
    const withNewDraft = await aPost()
    await aNewDraft('blog', withNewDraft, { title: 'Neue Fassung' })
    const draft = await aPost({}, { draft: true })
    const today = await anEvent({ date: day('2031-03-10') })
    const over = await anEvent({ date: day('2031-03-09') })
    const cancelled = await anEvent({ cancelled: true })

    const offered = async (name: string, collection: 'blog' | 'events') => {
      const field = payload.globals.config
        .find((g) => g.slug === 'heroSettings')
        ?.flattenedFields.find((f) => f.name === name)
      if (field?.type !== 'relationship' || typeof field.filterOptions !== 'function') throw new Error(`no ${name}`)
      const where = await field.filterOptions({ req: { payload } } as never)
      // The choice list asks for the newest versions, like Payload's own field does.
      const { docs } = await payload.find({ collection, where: where as never, draft: true, limit: 0 })
      return (docs as unknown as Doc[]).map((d) => d.id)
    }

    const posts = await offered('pinnedPost', 'blog')
    expect(posts).toEqual(expect.arrayContaining([newestPost, olderPost, withNewDraft]))
    expect(posts).not.toContain(draft)
    const events = await offered('pinnedEvent', 'events')
    expect(events).toEqual(expect.arrayContaining([nextEvent, laterEvent, today]))
    expect(events).not.toContain(over)
    expect(events).not.toContain(cancelled)
    await payload.delete({ collection: 'events', id: today })
  })
})
