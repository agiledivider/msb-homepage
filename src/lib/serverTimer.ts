import type { Payload } from 'payload'
import { inJob } from '@/plugins/errorLog/context'

/**
 * Repeats a job while the site runs. Only in the running Next server, never in
 * tests, builds, migrations or `payload run` scripts (those have no
 * NEXT_RUNTIME). Once per process and name, also across dev reloads. Jobs must
 * be idempotent: a second process runs them too. Returns whether it started.
 */
export function startServerTimer(
  payload: Payload,
  name: string,
  job: () => Promise<unknown>,
  firstRunMs: number,
  everyMs: number,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (env.NEXT_RUNTIME !== 'nodejs' || env.NODE_ENV === 'test' || env.NEXT_PHASE === 'phase-production-build')
    return false
  const started = Symbol.for(`msb.timer.${name}`)
  const g = globalThis as Record<symbol, unknown>
  if (g[started]) return false
  g[started] = true
  const run = () => inJob(name, () => job().catch((err) => payload.logger.error({ err }, `${name}: run failed`)))
  setTimeout(run, firstRunMs).unref()
  setInterval(run, everyMs).unref()
  return true
}
