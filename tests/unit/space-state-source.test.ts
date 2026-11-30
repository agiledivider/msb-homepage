/**
 * S1.8: the server fetches the open/closed state for every visitor, so it must
 * hit the SpaceAPI rarely, share one request, and keep the fallback behaviour
 * when the SpaceAPI is down. SpaceAPI faked at `fetch`, clock injected.
 */
import { describe, expect, it } from 'vitest'
import { SPACE_API } from '@/lib/spaceState'
import { createSpaceStateSource, FRESH_MS, STALE_MS } from '@/lib/spaceStateSource'

type Answer = { open: boolean; openUntil?: string } | 'down' | 'garbage'

function fakeSpaceApi(first: Answer) {
  let answer: Answer = first
  const urls: string[] = []
  const fetch = (async (url: string) => {
    urls.push(String(url))
    if (answer === 'down') throw new TypeError('fetch failed')
    if (answer === 'garbage') return new Response('<html>Bad Gateway</html>', { status: 200 })
    return Response.json({ space: 'MakerSpace Bonn e.V.', state: answer })
  }) as typeof globalThis.fetch
  return { fetch, urls, set: (a: Answer) => (answer = a) }
}

function setup(first: Answer) {
  let t = 1_000_000
  const api = fakeSpaceApi(first)
  const get = createSpaceStateSource({ fetch: api.fetch, now: () => t })
  return { api, get, advance: (ms: number) => (t += ms) }
}

describe('server-side space state', () => {
  it('asks the SpaceAPI and returns its state', async () => {
    const { api, get } = setup({ open: true, openUntil: '21:00' })
    expect(await get()).toEqual({ open: true, openUntil: '21:00' })
    expect(api.urls).toEqual([SPACE_API])
  })

  it('answers many visitors with one upstream request per minute', async () => {
    const { api, get, advance } = setup({ open: false })
    await Promise.all([get(), get(), get()])
    advance(FRESH_MS - 1)
    await get()
    expect(api.urls).toHaveLength(1)

    api.set({ open: true })
    advance(1)
    expect(await get()).toEqual({ open: true })
    expect(api.urls).toHaveLength(2)
  })

  it.each(['down', 'garbage'] as const)('keeps the last state while the SpaceAPI is %s, then gives up', async (bad) => {
    const { api, get, advance } = setup({ open: true })
    await get()
    api.set(bad)

    advance(FRESH_MS)
    expect(await get()).toEqual({ open: true })
    advance(STALE_MS - FRESH_MS)
    expect(await get()).toEqual({ open: true })
    advance(FRESH_MS)
    expect(await get()).toBeNull() // too old: the strip shows its fallback
  })

  it('returns null when the SpaceAPI never answered, and does not retry before a minute', async () => {
    const { api, get, advance } = setup('down')
    expect(await get()).toBeNull()
    advance(FRESH_MS / 2)
    expect(await get()).toBeNull()
    expect(api.urls).toHaveLength(1)
  })
})
