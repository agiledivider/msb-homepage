/** S6.12: errors on their real way through Payload: a save that breaks, a job that breaks, and the test button. */
import type { Payload } from 'payload'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { withRequestContext } from '@/plugins/errorLog/context'
import { setErrorLog } from '@/plugins/errorLog/instance'
import { aLogin, type Login } from '../helpers/cmsRest'
import { anErrorLog, settled } from '../helpers/errorLog'

let payload: Payload
let admin: Login
let editor: Login
let errors: ReturnType<typeof anErrorLog>
let restoreDb: (() => void) | undefined

/** One request like in production: src/app/(payload)/api/[...slug]/route.ts wraps the handler the same way. */
const request = async (method: string, path: string, login?: Login, data?: unknown) => {
  const { handleEndpoints } = await import('payload')
  const { default: config } = await import('@payload-config')
  const handler = withRequestContext((req: Request) => handleEndpoints({ config, request: req }))
  return handler(
    new Request(`http://localhost:3000/api${path}`, {
      method,
      headers: {
        ...(login ? { Authorization: `JWT ${login.token}` } : {}),
        ...(data ? { 'Content-Type': 'application/json' } : {}),
      },
      body: data ? JSON.stringify(data) : undefined,
    }),
    undefined,
  )
}

/** Every new blog post fails in the database from now on. */
const breakSaves = () => {
  const broken = vi.spyOn(payload.db, 'create').mockRejectedValue(
    new Error('Failed query: insert into `blog` (`title`) values (?)\nparams: Erikas Geheimnis', {
      cause: new Error('SQLITE_CORRUPT: database disk image is malformed'),
    }),
  )
  restoreDb = () => broken.mockRestore()
}

beforeAll(async () => {
  const { getPayloadClient } = await import('@/lib/getPayload')
  payload = await getPayloadClient()
  admin = await aLogin(payload, 'fehler-admin', ['editorial:admin', 'blog:create', 'blog:read'])
  editor = await aLogin(payload, 'fehler-redakteur', ['editorial:review'])
})

beforeEach(() => {
  errors = anErrorLog()
  setErrorLog(errors.log)
})

afterEach(() => {
  restoreDb?.()
  restoreDb = undefined
  setErrorLog(undefined)
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

describe('a save that breaks', () => {
  it('is recorded with the request, but without the content', async () => {
    breakSaves()
    const res = await request('POST', '/blog?draft=true', admin, { title: 'Erikas Geheimnis', slug: 'fehler-test' })
    expect(res.status).toBe(500)
    expect(await res.text()).not.toContain('SQLITE')

    const { groups } = errors.log.overview()
    expect(groups).toHaveLength(1)
    expect(groups[0]).toMatchObject({ count: 1 })
    expect(groups[0]?.latest[0]).toMatchObject({
      kind: 'cms',
      method: 'POST',
      path: '/api/blog?draft=…',
      cause: 'SQLITE_CORRUPT: database disk image is malformed',
    })
    expect(errors.stored()).not.toContain('Geheimnis')
    await settled()
    expect(errors.messages.map((m) => m.body).join()).toContain('(CMS /api/blog)')
  })

  it('is none when the editor made the mistake', async () => {
    expect((await request('POST', '/blog', admin, { title: '' })).status).toBe(400)
    expect((await request('GET', '/blog/999999', admin)).status).toBe(404)
    expect((await request('GET', '/gibt-es-nicht')).status).toBe(404)
    expect((await request('POST', '/users/login', undefined, { email: 'x@test.de', password: 'falsch' })).status).toBe(
      401,
    )
    expect((await request('GET', '/media/file/gibt-es-nicht.jpg')).status).toBe(500)
    expect(errors.log.overview().groups).toEqual([])
  })
})

describe('a job that breaks', () => {
  it('is recorded with its name', async () => {
    const { startServerTimer } = await import('@/lib/serverTimer')
    vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval'] })
    const job = async () => {
      throw new Error('nothing works')
    }
    const env = { NEXT_RUNTIME: 'nodejs', NODE_ENV: 'production' } as unknown as NodeJS.ProcessEnv
    startServerTimer(payload, 'broken job', job, 1_000, 60_000, env)
    await vi.advanceTimersByTimeAsync(1_000)
    const [group] = errors.log.overview().groups
    expect(group?.latest[0]).toMatchObject({
      kind: 'job',
      place: 'broken job',
      message: 'broken job: run failed: nothing works',
    })
  })
})

describe('the test button', () => {
  it('sends a test error the whole way: 500, on the page, and as a message', async () => {
    const res = await request('POST', '/errors/test', admin)
    expect(res.status).toBe(500)
    await settled()
    expect(errors.log.overview().groups[0]?.latest[0]).toMatchObject({ kind: 'test', name: 'Testfehler' })
    expect(errors.messages).toHaveLength(1)
    expect(errors.messages[0]?.body).toMatch(/^Test: /)
    expect(await (await request('GET', '/errors/push', admin)).json()).toMatchObject({
      configured: true,
      last: { ok: true },
    })
  })

  it('stops after five an hour', async () => {
    const answers = []
    for (let i = 0; i < 6; i++) answers.push((await request('POST', '/errors/test', admin)).status)
    expect(answers).toEqual([500, 500, 500, 500, 500, 429])
  })

  it.each([
    ['POST', '/errors/test'],
    ['GET', '/errors/push'],
  ])('%s %s is for admins only', async (method, path) => {
    expect((await request(method, path)).status).toBe(401)
    expect((await request(method, path, editor)).status).toBe(403)
    expect(errors.log.overview().groups).toEqual([])
  })
})
