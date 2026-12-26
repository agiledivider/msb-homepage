import type { Endpoint, PayloadRequest } from 'payload'
import { isCmsUser } from '@/access/admin'
import { isAdmin } from '@/access/roles'
import { TestError } from './entry'
import type { ErrorLog } from './errorLog'
import { errorLog } from './instance'

/** The error log for an admin, otherwise the refusal. */
function forAdmin(req: PayloadRequest): ErrorLog | Response {
  if (!isCmsUser(req.user)) return Response.json({ error: 'unauthorized' }, { status: 401 })
  if (!isAdmin(req.user)) return Response.json({ error: 'forbidden' }, { status: 403 })
  return errorLog() ?? Response.json({ error: 'not running' }, { status: 503 })
}

/**
 * POST /api/errors/test: fails on purpose, so the test error goes the way of
 * every other one. A 500 is therefore the good answer.
 */
const testEndpoint: Endpoint = {
  path: '/errors/test',
  method: 'post',
  handler: async (req) => {
    const log = forAdmin(req)
    if (log instanceof Response) return log
    if (!log.mayTest()) return Response.json({ error: 'too many tests' }, { status: 429 })
    throw new TestError('Mit dem Knopf im CMS ausgelöst, kein echter Fehler.')
  },
}

/** GET /api/errors/push: whether the last push message got through, asked by the test button. */
const pushEndpoint: Endpoint = {
  path: '/errors/push',
  method: 'get',
  handler: async (req) => {
    const log = forAdmin(req)
    return log instanceof Response ? log : Response.json(log.pushStatus())
  },
}

export const errorEndpoints: Endpoint[] = [testEndpoint, pushEndpoint]
