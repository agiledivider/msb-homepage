/** S6.12: recording server errors and telling the admins, without a flood on the disk or on their phones. */
import { EventEmitter } from 'node:events'
import { chmodSync, readdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { TestError } from '@/plugins/errorLog/entry'
import { LIMITS } from '@/plugins/errorLog/errorLog'
import { setErrorLog } from '@/plugins/errorLog/instance'
import { ntfyConfig } from '@/plugins/errorLog/push'
import { captureRequestError, errorDir, startErrorLog, watchProcess } from '@/plugins/errorLog/start'
import { elementAt } from '../helpers/elementAt'
import { anErrorLog, DAY, HOUR, MINUTE, settled } from '../helpers/errorLog'

const word = (i: number) => String.fromCharCode(97 + (i % 26), 97 + (Math.floor(i / 26) % 26), 97 + Math.floor(i / 676))
/** Always the same place in the code, so only the message tells two of these apart. */
const anError = (message = 'SQLITE_ERROR: no such table: blog') =>
  Object.assign(new Error(message), { stack: `Error: ${message}\n    at query (/app/db.js:1:2)` })
const aPage = (at: string, routePath = '/(frontend)/events/[slug]') => ({
  next: { method: 'GET', path: at, routePath, routeType: 'render' },
})

afterEach(() => setErrorLog(undefined))

describe('recording', () => {
  it('a page that fails: when, what was requested, what went wrong, and the digest the visitor sees', () => {
    const { log } = anErrorLog()
    setErrorLog(log)
    captureRequestError(
      Object.assign(new TypeError('x is undefined', { cause: anError() }), { digest: '1234567' }),
      { method: 'GET', path: '/events/laser?von=heute' },
      { routePath: '/(frontend)/events/[slug]/page', routeType: 'render' },
    )
    const [group] = log.overview().groups
    expect(group?.count).toBe(1)
    expect(group?.latest[0]).toMatchObject({
      at: '2027-01-10T10:00:00.000Z',
      kind: 'page',
      method: 'GET',
      path: '/events/laser?von=…',
      place: '/events/[slug]',
      name: 'TypeError',
      message: 'x is undefined',
      cause: 'SQLITE_ERROR: no such table: blog',
      digest: '1234567',
      version: 'v1',
    })
    expect(group?.latest[0].stack[0]).toMatch(/^at .*error-log\.test\.ts/)
    expect(group?.latest[0].id).toMatch(/^[0-9a-f]{8}$/)
  })

  it('an unhandled rejection and an uncaught exception', () => {
    const { log } = anErrorLog()
    const server = new EventEmitter()
    watchProcess(server, log)
    server.emit('unhandledRejection', new Error('nobody waited for me'), Promise.resolve())
    server.emit('uncaughtExceptionMonitor', new Error('nobody caught me'), 'uncaughtException')
    expect(log.overview().groups.map((g) => [g.latest[0].kind, g.latest[0].message])).toEqual(
      expect.arrayContaining([
        ['server', 'nobody waited for me'],
        ['server', 'nobody caught me'],
      ]),
    )
  })

  it('counts an error once that two places report', () => {
    const { log } = anErrorLog()
    const error = anError()
    log.capture({ error })
    log.capture({ error, ...aPage('/events/a') })
    expect(log.overview().groups[0]?.count).toBe(1)
  })

  it('names a cause once, although the database driver wraps it twice', () => {
    const { log } = anErrorLog()
    const inner = Object.assign(new Error('no such table: blog'), { code: 'SQLITE_ERROR' })
    const outer = Object.assign(new Error('SQLITE_ERROR: no such table: blog', { cause: inner }), {
      code: 'SQLITE_ERROR',
    })
    log.capture({ error: new Error('Failed query: select 1 from "blog"', { cause: outer }) })
    expect(log.overview().groups[0]?.latest[0].cause).toBe('SQLITE_ERROR: no such table: blog')
  })

  it('writes no personal data to the disk', () => {
    const { log, stored } = anErrorLog({ secrets: ['mein-server-geheimnis'] })
    const error = Object.assign(new Error('Failed query: insert into `users`\nparams: Erika,erika@example.org'), {
      email: 'erika@example.org',
      cause: new Error('for erika@example.org, mein-server-geheimnis'),
    })
    log.capture({ error, note: 'saving erika@example.org', ...aPage('/preview/link?t=abc&erika@example.org') })
    expect(log.overview().groups).toHaveLength(1)
    expect(stored()).not.toMatch(/erika|abc|geheimnis/i)
  })
})

describe('the same error', () => {
  it.each([
    ['another page', anError('Cannot read x'), anError('Cannot read x')],
    ['another number', anError('row 12 is locked'), anError('row 345 is locked')],
    ['another value', anError("no field 'title'"), anError("no field 'slug'")],
    [
      'another query on the same table',
      anError('Failed query: select "id" from "blog" where a\nparams: 1'),
      anError('Failed query: select "id", "title" from "blog" limit 2\nparams: 1,2'),
    ],
    [
      'a much longer query on the same table',
      anError(`Failed query: select ${'"column", '.repeat(100)} from "blog" where a`),
      anError('Failed query: select "id" from "blog"'),
    ],
    [
      'any query on a broken table',
      new Error('Failed query: select "id" from "blog"', { cause: anError() }),
      new Error('Failed query: update "blog" set a = 1', { cause: anError() }),
    ],
  ])('%s: one row with the count', (_, a, b) => {
    const { log, clock } = anErrorLog()
    log.capture({ error: a, ...aPage('/events/a-1') })
    clock.now += MINUTE
    log.capture({ error: b, ...aPage('/events/b-2') })
    const { groups } = log.overview()
    expect(groups).toHaveLength(1)
    expect(groups[0]).toMatchObject({ count: 2, first: clock.now - MINUTE, last: clock.now })
    expect(groups[0]?.latest.map((e) => e.path)).toEqual(['/events/b-2', '/events/a-1'])
  })

  it.each([
    ['another message', anError('one'), anError('two')],
    [
      'another broken table',
      new Error('Failed query: select a from "blog"', { cause: anError('SQLITE_ERROR: no such table: blog') }),
      new Error('Failed query: select a from "events"', { cause: anError('SQLITE_ERROR: no such table: events') }),
    ],
    ['another table', anError('Failed query: select a from "blog"'), anError('Failed query: select a from "events"')],
  ])('%s: two rows, the newest first', (_, a, b) => {
    const { log, clock } = anErrorLog()
    log.capture({ error: a })
    clock.now += MINUTE
    log.capture({ error: b })
    expect(log.overview().groups.map((g) => g.count)).toEqual([1, 1])
    expect(log.overview().groups[0]?.last).toBe(clock.now)
  })
})

describe('push messages', () => {
  it('say that and where something failed, and nothing else', async () => {
    const { log, messages } = anErrorLog()
    log.capture({ error: anError('Erika fehlt'), ...aPage('/events/fest-bei-erika?x=1') })
    await settled()
    expect(messages).toHaveLength(1)
    expect(messages[0]?.body).toBe(
      'Auf der Website ist ein Fehler aufgetreten (Seite /events/[slug]). Mehr dazu im CMS: https://msb.test/admin/fehler',
    )
    expect(messages[0]?.headers.Title).toBe('Homepage-Fehler (msb.test)')
    expect(JSON.stringify(messages[0])).not.toMatch(/erika/i)
  })

  it('name the start page, and of a CMS address only its fixed start', async () => {
    const { log, messages } = anErrorLog()
    log.capture({ error: anError('a'), ...aPage('/', '/(frontend)/page') })
    log.capture({
      error: anError('b'),
      ...aPage('/admin/collections/blog/12', '/(payload)/admin/[[...segments]]/page'),
    })
    log.capture({ error: anError('c'), ...aPage('/api/media/file/Erika.jpg', '/(payload)/api/[...slug]/route') })
    await settled()
    expect(messages.map((m) => /\((.*?)\)\./.exec(m.body)?.[1])).toEqual([
      'Startseite',
      'CMS /admin/collections/blog/…',
      'CMS /api/media/…',
    ])
  })

  it('come at once, then daily with the count, also across a restart', async () => {
    const { log, clock, messages, restarted } = anErrorLog()
    log.capture({ error: anError() })
    clock.now += HOUR
    log.capture({ error: anError() })
    await settled()
    expect(messages).toHaveLength(1)

    const next = restarted()
    next.capture({ error: anError() })
    await settled()
    expect(messages).toHaveLength(1)

    clock.now += 23 * HOUR
    next.capture({ error: anError() })
    await settled()
    expect(messages).toHaveLength(2)
    expect(messages[1]?.body).toContain('tritt weiter auf (Server), 3-mal seit der letzten Nachricht')
  })

  it('come at once for a different error', async () => {
    const { log, messages } = anErrorLog()
    log.capture({ error: anError('one') })
    log.capture({ error: anError('two') })
    await settled()
    expect(messages).toHaveLength(2)
  })

  it('stop when hundreds of different errors come at once, and say so', async () => {
    const { log, clock, messages } = anErrorLog()
    for (let i = 0; i < 300; i++) log.capture({ error: anError(`broken ${word(i)}`) })
    await settled()
    expect(messages).toHaveLength(6)
    expect(messages[5]?.body).toContain('Neue Nachrichten gibt es erst wieder ab 12:00 Uhr.')
    expect(elementAt(messages, 4).body).not.toContain('erst wieder')

    clock.now += HOUR
    log.capture({ error: anError('something else') })
    await settled()
    expect(messages).toHaveLength(7)
    expect(messages[6]?.body).toContain('Davor kamen 294 andere Fehler ohne eigene Nachricht.')
  })

  it('stay below 20 a day', async () => {
    const { log, clock, messages } = anErrorLog()
    for (let hour = 0; hour < 23; hour++) {
      for (let i = 0; i < 10; i++) log.capture({ error: anError(`broken ${word(hour * 10 + i)}`) })
      clock.now += HOUR
    }
    await settled()
    expect(messages).toHaveLength(20)
  })

  it('mark a test, which the daily limit does not hold back but an hourly one does', async () => {
    const { log, clock, messages } = anErrorLog()
    for (let i = 0; i < 8; i++) log.capture({ error: new TestError('x') })
    await settled()
    expect(messages).toHaveLength(5)
    expect(messages.every((m) => m.body.startsWith('Test: '))).toBe(true)
    expect(log.mayTest()).toBe(false)
    expect(log.overview().groups[0]?.latest[0].kind).toBe('test')

    log.capture({ error: anError() })
    await settled()
    expect(messages).toHaveLength(6)
    clock.now += HOUR
    expect(log.mayTest()).toBe(true)
  })

  it("on a developer's machine come only from the test button", async () => {
    const ntfy = { url: 'https://ntfy.test/x', token: '', siteUrl: 'http://localhost:3000', testsOnly: true }
    const { log, messages } = anErrorLog({ ntfy })
    log.capture({ error: anError() })
    log.capture({ error: new TestError('x') })
    await settled()
    expect(messages.map((m) => m.body.slice(0, 5))).toEqual(['Test:'])
    expect(log.overview().groups).toHaveLength(2)
  })

  it('limit tests without a push address, too', () => {
    const { log } = anErrorLog({ ntfy: null })
    for (let i = 0; i < 5; i++) log.capture({ error: new TestError('x') })
    expect(log.mayTest()).toBe(false)
  })
})

describe('when ntfy is down', () => {
  it('tries three times, records the error, and tries again later', async () => {
    let calls = 0
    const down = (async () => {
      calls++
      throw new TypeError('fetch failed')
    }) as unknown as typeof fetch
    const { log, clock, complaints } = anErrorLog({ fetch: down })
    log.capture({ error: anError() })
    await settled()
    expect(calls).toBe(3)
    expect(log.overview().groups).toHaveLength(1)
    expect(log.overview().push.last).toEqual({ at: clock.now, ok: false })
    expect(complaints).toEqual(['error log: the push message could not be sent'])

    log.capture({ error: anError() })
    await settled()
    expect(calls).toBe(3)
    clock.now += 15 * MINUTE
    log.capture({ error: anError() })
    await settled()
    expect(calls).toBe(6)
  })

  it('does not make the failing request wait', () => {
    const never = (() => new Promise(() => {})) as unknown as typeof fetch
    const { log } = anErrorLog({ fetch: never })
    expect(log.capture({ error: anError() })).toBeUndefined()
    expect(log.overview().groups).toHaveLength(1)
  })
})

describe('a flood', () => {
  it('of one error is counted, not written down each time', () => {
    const { log, stored, restarted } = anErrorLog()
    for (let i = 0; i < 5_000; i++) log.capture({ error: anError() })
    expect(log.overview().groups[0]).toMatchObject({ count: 5_000 })
    expect(log.overview().omitted).toBe(0)
    expect(restarted().overview().groups[0]?.count).toBe(5_000)
    expect(stored().match(/no such table/g)).toHaveLength(LIMITS.perGroupAndDay)
  })

  it('of different errors ends at the daily limit, and the page can say how many are missing', () => {
    const { log, clock, stored, restarted } = anErrorLog()
    for (let i = 0; i < LIMITS.groupsPerDay + 50; i++) log.capture({ error: anError(`broken ${word(i)}`) })
    expect(log.overview()).toMatchObject({ omitted: 50 })
    expect(log.overview().groups).toHaveLength(LIMITS.groupsPerDay)
    expect(stored().length).toBeLessThan(LIMITS.bytesPerDay)

    const next = restarted()
    next.capture({ error: anError('one more') })
    expect(next.overview().omitted).toBe(51)
    clock.now += DAY
    next.capture({ error: anError('one more') })
    expect(next.overview().groups).toHaveLength(LIMITS.groupsPerDay + 1)
  })
})

describe('14 days', () => {
  it.each([
    ['in winter', '2027-01-10T10:00:00Z'],
    ['across the change to summer time', '2027-03-20T22:30:00Z'],
    ['across the change to winter time', '2027-10-25T23:30:00Z'],
  ])('%s: shown until then, gone after, and deleted within a day', (_, start) => {
    const { log, clock, dir } = anErrorLog()
    clock.now = Date.parse(start)
    log.capture({ error: anError() })
    clock.now += 14 * DAY
    expect(log.overview().groups).toHaveLength(1)
    clock.now += 1
    expect(log.overview().groups).toHaveLength(0)
    clock.now += DAY
    log.prune()
    expect(readdirSync(dir).filter((f) => f.endsWith('.jsonl'))).toEqual([])
  })
})

describe('trouble of its own', () => {
  it('a folder it cannot write to: the message still goes out, the page says so, nothing throws', async () => {
    const { log, dir, messages, complaints } = anErrorLog()
    chmodSync(dir, 0o500)
    try {
      for (let i = 0; i < 50; i++) log.capture({ error: anError() })
      await settled()
      expect(log.overview()).toMatchObject({ writeFailed: true, groups: [] })
      expect(messages).toHaveLength(1)
      expect(complaints).toEqual(['error log: not working (EACCES)'])
    } finally {
      chmodSync(dir, 0o700)
    }
  })

  it('damaged files: the readable lines still count', () => {
    const { log, dir, restarted } = anErrorLog()
    log.capture({ error: anError() })
    writeFileSync(path.join(dir, '2027-01-09.jsonl'), '{"id":"half a li')
    const next = restarted()
    writeFileSync(path.join(dir, 'state.json'), '{')
    expect(next.overview().groups).toHaveLength(1)
    expect(restarted().overview().groups).toHaveLength(1)
  })

  it.each<[string, unknown]>([
    ['nothing', undefined],
    ['a number', 42],
    ['an object without a message', { a: 1 }],
    [
      'a getter that throws',
      Object.defineProperty({}, 'message', {
        get: () => {
          throw new Error('x')
        },
      }),
    ],
  ])('something odd is thrown: %s', (_, error) => {
    const { log } = anErrorLog()
    expect(() => log.capture({ error })).not.toThrow()
  })
})

describe('where it runs', () => {
  it('sends only with an address, and outside the live server only tests', () => {
    const env = {
      NODE_ENV: 'production',
      BACKUP_NTFY_URL: 'https://ntfy.test/x',
      NEXT_PUBLIC_SERVER_URL: 'https://msb.test/',
    }
    const live = { url: 'https://ntfy.test/x', token: '', siteUrl: 'https://msb.test', testsOnly: false }
    expect(ntfyConfig(env)).toEqual(live)
    expect(ntfyConfig({ ...env, NODE_ENV: 'development' })).toEqual({ ...live, testsOnly: true })
    expect(ntfyConfig({ ...env, BACKUP_NTFY_URL: '' })).toBeNull()
  })

  it('keeps its files next to the live database', () => {
    expect(errorDir({ NODE_ENV: 'production', DATABASE_URI: 'file:/app/data/msb.db' })).toBe('/app/data/error-log')
    expect(errorDir({ NODE_ENV: 'development' })).toBe(path.resolve('.dev-server/error-log'))
  })

  it('does not listen in tests or while the static site is made', () => {
    const before = process.listenerCount('unhandledRejection')
    startErrorLog({ NODE_ENV: 'test' })
    startErrorLog({ NODE_ENV: 'production', STATIC_EXPORT: 'true' })
    expect(process.listenerCount('unhandledRejection')).toBe(before)
  })
})
