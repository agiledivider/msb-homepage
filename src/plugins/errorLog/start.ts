import { readFileSync } from 'node:fs'
import path from 'node:path'
import { secretsIn } from './clean'
import type { NextRequestInfo } from './entry'
import { ErrorLog } from './errorLog'
import { errorLog, setErrorLog } from './instance'
import { ntfyConfig } from './push'

type Env = Record<string, string | undefined>

const PRUNE_EVERY_MS = 60 * 60_000

/** Next to the database, on the volume that survives an update; the backup takes only the database file. */
export function errorDir(env: Env): string {
  if (env.NODE_ENV !== 'production') return path.resolve('.dev-server/error-log')
  const db = /^file:(.+)$/.exec(env.DATABASE_URI ?? '')?.[1] ?? './msb.db'
  return path.resolve(path.dirname(db), 'error-log')
}

/** Tells apart the errors before and after an update. */
const buildId = (): string | undefined => {
  try {
    return readFileSync(path.resolve('.next/BUILD_ID'), 'utf8').trim().slice(0, 40) || undefined
  } catch {
    return undefined
  }
}

/**
 * Called once by src/instrumentation.ts when the server starts. Not while the
 * static site is made: that is a second server on a copy of the database.
 */
export function startErrorLog(env: Env = process.env): void {
  if (errorLog() || env.NODE_ENV === 'test' || env.STATIC_EXPORT === 'true') return
  const log = new ErrorLog({
    dir: errorDir(env),
    now: Date.now,
    secrets: secretsIn(env),
    version: buildId(),
    ntfy: ntfyConfig(env),
    fetch: (...args) => fetch(...args),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms).unref()),
    complain: (message) => console.error(message),
  })
  setErrorLog(log)
  watchProcess(process, log)
  log.prune()
  setInterval(() => log.prune(), PRUNE_EVERY_MS).unref()
}

/**
 * Errors nobody caught. Listening changes nothing else: the monitor event is
 * only for looking, and Next has its own listener for rejections, which keeps
 * the server running.
 */
export function watchProcess(target: Pick<NodeJS.EventEmitter, 'on'>, log: ErrorLog): void {
  target.on('uncaughtExceptionMonitor', (error) => log.capture({ error }))
  target.on('unhandledRejection', (error) => log.capture({ error }))
  target.on('exit', () => log.close())
}

type NextRequest = { path: string; method: string }
type NextContext = { routePath: string; routeType: string }

/** Next reports what fails in pages, route files, actions and the proxy. */
export function captureRequestError(error: unknown, request: NextRequest, context: NextContext): void {
  const next: NextRequestInfo = {
    method: request.method,
    path: request.path,
    routePath: context.routePath,
    routeType: context.routeType,
  }
  errorLog()?.capture({ error, next })
}
