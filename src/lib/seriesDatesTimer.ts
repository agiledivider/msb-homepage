import type { Payload } from 'payload'
import { generateSeriesDates } from './seriesDates'

/**
 * Keeps the series' dates topped up while the site runs (S5.38): a first run a
 * few minutes after start, then every few hours. Only in the running Next
 * server, never in tests, builds, migrations or `payload run` scripts (those
 * have no NEXT_RUNTIME). Once per process, also across dev reloads. Idempotent,
 * so an extra run (a second process, the prod seed) does no harm.
 */
const FIRST_RUN_MS = 5 * 60_000
const EVERY_MS = 6 * 60 * 60_000
const STARTED = Symbol.for('msb.seriesDatesTimer')

export function startSeriesDatesTimer(payload: Payload, env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.NEXT_RUNTIME !== 'nodejs' || env.NODE_ENV === 'test' || env.NEXT_PHASE === 'phase-production-build')
    return false
  const g = globalThis as Record<symbol, unknown>
  if (g[STARTED]) return false
  g[STARTED] = true
  const run = () =>
    generateSeriesDates(payload).catch((err) => payload.logger.error({ err }, 'series dates: run failed'))
  setTimeout(run, FIRST_RUN_MS).unref()
  setInterval(run, EVERY_MS).unref()
  return true
}
