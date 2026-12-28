/**
 * S5.47: editors pin a post or an event from its own page in the CMS. The control
 * talks to the real REST API here, with a real editor's login.
 */
import { randomUUID } from 'node:crypto'
import type { Payload } from 'payload'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { type CmsCall, changePin, type PinTarget, readPin } from '@/lib/heroPinControl'
import type { HeroSetting } from '@/payload-types'
import { aLogin, rest } from '../helpers/cmsRest'
import { aNewDraft, anEntry } from '../helpers/entries'

const NOW = new Date('2031-03-10T15:00:00.000Z')
const day = (d: string) => `${d}T12:00:00.000Z`

let payload: Payload
let editor: CmsCall

const callAs =
  (token: string): CmsCall =>
  async <T>(path: string, body?: object) => {
    const answer = await rest(token, body ? 'POST' : 'GET', path, body)
    if (answer.status >= 400) throw new Error(`HTTP ${answer.status}`)
    return answer.body as T
  }

const aPost = async (data = {}, options = {}): Promise<PinTarget & { id: number }> => ({
  collection: 'blog',
  id: await anEntry('blog', data, options),
})
const anEvent = async (data = {}, options = {}): Promise<PinTarget & { id: number }> => ({
  collection: 'events',
  id: await anEntry('events', { date: day('2031-05-01'), ...data }, options),
})
const hero = () => payload.findGlobal({ slug: 'heroSettings', depth: 0 })
const setHero = (data: Partial<HeroSetting>) => payload.updateGlobal({ slug: 'heroSettings', data: data as never })
const stand = (target: PinTarget) => readPin(editor, target, NOW)
/** An editor looks at the page and presses the button. */
const press = async (action: 'pin' | 'release', target: PinTarget, call = editor) =>
  changePin(call, target, action, await stand(target), NOW)

beforeAll(async () => {
  const { getPayloadClient } = await import('@/lib/getPayload')
  payload = await getPayloadClient()
  editor = callAs((await aLogin(payload, `pin-button-${randomUUID()}`, ['blog:read', 'events:read'])).token)
})
beforeEach(async () => {
  await setHero({ pinnedPost: null, pinnedPostUntil: null, pinnedEvent: null })
})

describe('the pin control of a post', () => {
  it('pins and releases', async () => {
    const post = await aPost()
    expect(await stand(post)).toEqual({ pinned: false })
    await press('pin', post)
    expect((await hero()).pinnedPost).toBe(post.id)
    expect(await stand(post)).toMatchObject({ pinned: true })
    await press('release', post)
    expect((await hero()).pinnedPost).toBeNull()
  })

  it('names the pinned post and replaces it, without its end date', async () => {
    const [first, second] = [await aPost({ title: 'Der erste' }), await aPost()]
    await setHero({ pinnedPost: first.id, pinnedPostUntil: day('2031-03-20') })
    expect(await stand(second)).toEqual({ pinned: false, other: '„Der erste“' })
    await press('pin', second)
    expect(await hero()).toMatchObject({ pinnedPost: second.id, pinnedPostUntil: null })
  })

  it('shows the end date, and offers to pin again once it has passed', async () => {
    const post = await aPost()
    await setHero({ pinnedPost: post.id, pinnedPostUntil: day('2031-03-10') })
    expect(await stand(post)).toEqual({ pinned: true, until: '10.03.2031', renewable: false })
    await setHero({ pinnedPostUntil: day('2031-03-09') })
    expect(await stand(post)).toMatchObject({ renewable: true, problem: expect.stringContaining('09.03.2031') })
    await press('pin', post)
    expect(await stand(post)).toEqual({ pinned: true, renewable: false })
  })

  it('goes by the live version, not by a newer draft', async () => {
    const post = await aPost({ title: 'Online' })
    await aNewDraft('blog', post.id, { title: 'GEHEIM' })
    expect(await stand(post)).toEqual({ pinned: false })
    await press('pin', post)
    expect(await stand(await aPost())).toMatchObject({ other: '„Online“' })
  })

  it.each([
    ['a draft', {}, { draft: true }],
    ['not approved', { reviewStatus: 'in_review' }, {}],
  ])('is blocked for %s, which can still be released', async (_name, data, options) => {
    const post = await aPost(data, options)
    expect(await stand(post)).toMatchObject({ blocked: expect.stringContaining('nicht online') })
    await setHero({ pinnedPost: post.id, pinnedPostUntil: day('2031-03-01') })
    expect(await stand(post)).toMatchObject({ pinned: true, renewable: false, problem: expect.any(String) })
    await press('release', post)
    expect((await hero()).pinnedPost).toBeNull()
  })
})

describe('the pin control of an event', () => {
  it('pins, names what it replaces with its day, and releases', async () => {
    const [first, second] = [await anEvent({ title: 'Offene Tür', date: day('2031-04-08') }), await anEvent()]
    await press('pin', first)
    expect(await stand(second)).toEqual({ pinned: false, other: '„Offene Tür“ am 08.04.2031' })
    await press('pin', second)
    expect((await hero()).pinnedEvent).toBe(second.id)
    await press('release', second)
    expect((await hero()).pinnedEvent).toBeNull()
  })

  it.each([
    ['a draft', {}, { draft: true }, /nicht online/],
    ['cancelled', { cancelled: true }, {}, /abgesagt/],
    ['over', { date: day('2031-03-09') }, {}, /09\.03\.2031 ist vorbei/],
  ])('is blocked when the event is %s, which can still be released', async (_name, data, options, reason) => {
    const event = await anEvent(data, options)
    expect(await stand(event)).toMatchObject({ blocked: expect.stringMatching(reason) })
    await setHero({ pinnedEvent: event.id })
    expect(await stand(event)).toMatchObject({ pinned: true, problem: expect.stringMatching(reason) })
    expect(await stand(await anEvent())).toMatchObject({ other: expect.stringContaining('wirkt gerade nicht') })
    await press('release', event)
    expect((await hero()).pinnedEvent).toBeNull()
  })

  it('can be pinned on its day', async () => {
    expect(await stand(await anEvent({ date: day('2031-03-10') }))).toEqual({ pinned: false })
  })
})

describe('pinning', () => {
  it('changes nothing else: not the hero, not the other pin, not the entry', async () => {
    const [post, event] = [await aPost(), await anEvent()]
    await setHero({ pinnedEvent: event.id, badge: 'SEIT 2018', headline: 'Bau, was du willst.' })
    const entry = () => payload.findByID({ collection: 'blog', id: post.id, depth: 0 })
    const before = { hero: await hero(), entry: await entry() }
    await press('pin', post)
    expect(await hero()).toEqual({ ...before.hero, pinnedPost: post.id, updatedAt: expect.any(String) })
    expect(await entry()).toEqual(before.entry)
  })

  it('leaves alone what a colleague has pinned since the page was opened', async () => {
    const [mine, theirs] = [await aPost(), await aPost()]
    await press('pin', mine)
    const seen = await stand(mine)
    await press('pin', theirs)
    expect(await changePin(editor, mine, 'release', seen, NOW)).toBe('outdated')
    expect((await hero()).pinnedPost).toBe(theirs.id)
  })

  it('does not pin an event that was cancelled since the page was opened', async () => {
    const event = await anEvent()
    const seen = await stand(event)
    await payload.db.updateOne({ collection: 'events', id: event.id, data: { cancelled: true } })
    expect(await changePin(editor, event, 'pin', seen, NOW)).toBe('outdated')
    expect((await hero()).pinnedEvent).toBeNull()
  })

  it('is refused without a login', async () => {
    const post = await aPost()
    await expect(press('pin', post, callAs(''))).rejects.toThrow('HTTP 403')
    expect((await hero()).pinnedPost).toBeNull()
  })
})
