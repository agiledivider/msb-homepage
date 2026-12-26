/** An error log in a temp folder with a clock and an ntfy of its own, for the tests of S6.12. */
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { ErrorLog, type ErrorLogDeps } from '@/plugins/errorLog/errorLog'

export const MINUTE = 60_000
export const HOUR = 60 * MINUTE
export const DAY = 24 * HOUR

type Message = { url: string; body: string; headers: Record<string, string> }

export function anErrorLog(overrides: Partial<ErrorLogDeps> = {}) {
  const dir = overrides.dir ?? mkdtempSync(path.join(tmpdir(), 'msb-errors-'))
  const clock = { now: Date.parse('2027-01-10T10:00:00Z') }
  const messages: Message[] = []
  const complaints: string[] = []
  const deps: ErrorLogDeps = {
    dir,
    now: () => clock.now,
    secrets: [],
    version: 'v1',
    ntfy: { url: 'https://ntfy.test/geheimes-thema', token: '', siteUrl: 'https://msb.test', testsOnly: false },
    complain: (m) => complaints.push(m),
    fetch: (async (url: string, init: RequestInit) => {
      messages.push({ url, body: String(init.body), headers: init.headers as Record<string, string> })
      return new Response('ok')
    }) as unknown as typeof fetch,
    sleep: async () => {},
    ...overrides,
  }
  const log = new ErrorLog(deps)
  return {
    log,
    clock,
    messages,
    complaints,
    dir,
    /** The same folder after the server was stopped and started again. */
    restarted: () => {
      log.close()
      return new ErrorLog(deps)
    },
    stored: () => storedIn(dir),
  }
}

/** Everything the log wrote, as text. */
export const storedIn = (dir: string): string =>
  readdirSync(dir)
    .map((name) => readFileSync(path.join(dir, name), 'utf8'))
    .join('\n')

/** Lets a message that is on its way arrive. */
export const settled = () => new Promise((resolve) => setTimeout(resolve, 5))
