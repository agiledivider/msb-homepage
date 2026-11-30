import { parseSpaceApi, SPACE_API, type SpaceState } from './spaceState'

/**
 * Server side of the open/closed state (S1.8): the homepage asks the SpaceAPI,
 * not every visitor's browser, so no visitor IP reaches status.makerspacebonn.de.
 *
 * One upstream request per FRESH_MS however many visitors ask; concurrent
 * callers share it. When the SpaceAPI is down, the last answer is served for up
 * to STALE_MS (like a browser keeping its last state today), then null, which
 * makes the top strip show its CMS fallback text.
 */
export const FRESH_MS = 60 * 1000
export const STALE_MS = 15 * 60 * 1000
const TIMEOUT_MS = 8000

type Deps = { fetch?: typeof fetch; now?: () => number }

export function createSpaceStateSource({ fetch: fetchImpl = fetch, now = Date.now }: Deps = {}) {
  let last: { state: SpaceState; at: number } | null = null
  let lastTry = Number.NEGATIVE_INFINITY
  let inFlight: Promise<void> | null = null

  const refresh = async () => {
    try {
      const res = await fetchImpl(SPACE_API, { signal: AbortSignal.timeout(TIMEOUT_MS), cache: 'no-store' })
      if (!res.ok) return
      const state = parseSpaceApi(await res.json())
      if (state) last = { state, at: now() }
    } catch {
      // Down, slow or not JSON: keep the last answer until it is too old.
    }
  }

  return async function get(): Promise<SpaceState | null> {
    // A failed try also waits FRESH_MS, so a dead SpaceAPI isn't hammered.
    if (now() - lastTry >= FRESH_MS) {
      lastTry = now()
      inFlight ??= refresh().finally(() => {
        inFlight = null
      })
    }
    if (inFlight) await inFlight
    return last && now() - last.at <= STALE_MS ? last.state : null
  }
}

/** The one source the /status.json route uses (per server process). */
export const getSpaceState = createSpaceStateSource()
