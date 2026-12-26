import { AsyncLocalStorage } from 'node:async_hooks'
import { randomBytes } from 'node:crypto'

/**
 * What the server was doing when something was logged (S6.12). Payload catches
 * the errors of its REST API itself and logs them without the request, and a
 * background job has none; both set it here.
 */
export type ErrorContext = { requestId: string; method: string; path: string } | { job: string }

// One per process: Next bundles this module more than once.
const KEY = Symbol.for('msb.errorLog.context')
const g = globalThis as { [KEY]?: AsyncLocalStorage<ErrorContext> }
g[KEY] ??= new AsyncLocalStorage<ErrorContext>()
const storage = g[KEY]

export const newId = () => randomBytes(4).toString('hex')

export const currentContext = (): ErrorContext | undefined => storage.getStore()

export const inJob = <T>(job: string, run: () => T): T => storage.run({ job }, run)

type Handler<Ctx> = (req: Request, ctx: Ctx) => Promise<Response>

/** Wraps a REST handler, so that an error logged while it runs knows the request. */
export const withRequestContext =
  <Ctx>(handler: Handler<Ctx>): Handler<Ctx> =>
  (req, ctx) =>
    storage.run(
      { requestId: newId(), method: req.method, path: new URL(req.url).pathname + new URL(req.url).search },
      () => handler(req, ctx),
    )
