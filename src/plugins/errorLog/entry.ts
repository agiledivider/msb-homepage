import { z } from 'zod'
import { textBefore } from '@/lib/textBefore'
import { cleanPath, cleanStack, cleanText, shorten } from './clean'
import { currentContext, type ErrorContext, newId } from './context'
import { fingerprint } from './fingerprint'

export const KINDS = ['page', 'request', 'cms', 'job', 'server', 'test'] as const
export type Kind = (typeof KINDS)[number]

export const KIND_LABEL: Record<Kind, string> = {
  page: 'Seite',
  request: 'Abruf', // files the site makes itself: calendar, sitemap, status
  cms: 'CMS',
  job: 'Hintergrundaufgabe',
  server: 'Server',
  test: 'Test',
}

/** One recorded error, as it lies on the disk: already cleaned, nothing else is stored. */
export const Entry = z.object({
  id: z.string(),
  at: z.string().datetime(),
  group: z.string(),
  kind: z.enum(KINDS),
  /** General enough for a push message: `/events/[slug]`, never the address itself. */
  place: z.string(),
  method: z.string().optional(),
  path: z.string().optional(),
  name: z.string(),
  message: z.string(),
  cause: z.string().optional(),
  stack: z.array(z.string()),
  /** What Next shows a visitor on the error page. */
  digest: z.string().optional(),
  version: z.string().optional(),
})
export type Entry = z.infer<typeof Entry>

export const TEST_ERROR = 'Testfehler'

/** Thrown by the button on the errors page; goes the same way as every other error. */
export class TestError extends Error {
  override name = TEST_ERROR
}

/** What Next's onRequestError tells about the request. */
export type NextRequestInfo = { method: string; path: string; routePath: string; routeType: string }

export type Seen = {
  error: unknown
  /** The text of the log line around the error. */
  note?: string
  next?: NextRequestInfo
}

const errorLike = (value: unknown) => {
  const e = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>
  const text = (key: string) => (typeof e[key] === 'string' ? (e[key] as string) : undefined)
  return {
    name:
      text('name')
        ?.replace(/[^\w.-]/g, '')
        .slice(0, 60) || 'Error',
    message: text('message') ?? (typeof value === 'string' ? value : ''),
    stack: text('stack') ?? '',
    code: text('code'),
    digest: text('digest'),
    cause: e.cause,
  }
}

const MAX_CAUSES = 3

/** The causes behind an error, e.g. "Failed query" ← "SQLITE_ERROR: no such table". */
function causesOf(error: ReturnType<typeof errorLike>, secrets: string[]): string | undefined {
  const causes: string[] = []
  let next = error.cause
  for (let depth = 0; next && depth < MAX_CAUSES; depth++) {
    const { code, message, name, cause } = errorLike(next)
    const text = shorten(cleanText(code && !message.includes(code) ? `${code}: ${message}` : message || name, secrets))
    // libsql wraps its own error once more, with the same text
    if (!causes.some((c) => c.includes(text))) causes.push(text)
    next = cause
  }
  return causes.length > 0 ? causes.join(' ← ') : undefined
}

const isCmsPath = (path: string) => /^\/(admin|api)(\/|\?|$)/.test(path)

/** `/(frontend)/events/[slug]/page` → `/events/[slug]` */
const publicRoute = (routePath: string) => routePath.replace(/\/\([^)]*\)/g, '').replace(/\/(page|route)$/, '') || '/'

/** Only the fixed start of a CMS address: what follows can be an id, a file or a token. */
function cmsPlace(path: string): string {
  const parts = textBefore(path, '?').split('/').slice(1)
  const keep = parts[0] === 'admin' && /^(collections|globals)$/.test(parts[1] ?? '') ? 3 : 2
  const fixed = parts.slice(0, keep).filter((p) => /^[a-z][a-zA-Z-]{0,40}$/.test(p))
  return `/${fixed.join('/')}${parts.length > fixed.length ? '/…' : ''}`
}

type Where = Pick<Entry, 'kind' | 'place' | 'method' | 'path'>

function whereOf(context: ErrorContext | undefined, next: NextRequestInfo | undefined, secrets: string[]): Where {
  const request = next ?? (context && 'path' in context ? context : undefined)
  if (request) {
    const path = cleanPath(request.path, secrets)
    const base = { method: request.method.replace(/[^A-Z]/gi, '').slice(0, 10), path }
    if (!next || isCmsPath(request.path)) return { ...base, kind: 'cms', place: cmsPlace(path) }
    return { ...base, kind: next.routeType === 'route' ? 'request' : 'page', place: publicRoute(next.routePath) }
  }
  if (context && 'job' in context) return { kind: 'job', place: context.job }
  return { kind: 'server', place: '' }
}

export type EntryDeps = { now: Date; secrets: string[]; version?: string }

export function toEntry({ error, note, next }: Seen, { now, secrets, version }: EntryDeps): Entry {
  const e = errorLike(error)
  const context = currentContext()
  const message = cleanText([note, e.message].filter(Boolean).join(': ') || e.name, secrets)
  const parts = {
    name: e.name,
    message,
    cause: causesOf(e, secrets),
    stack: cleanStack(e.stack, e.message, secrets),
  }
  const where = whereOf(context, next, secrets)
  return {
    id: context && 'requestId' in context ? context.requestId : newId(),
    at: now.toISOString(),
    group: fingerprint(parts),
    ...where,
    ...(e.name === TEST_ERROR ? { kind: 'test' as const } : {}),
    ...parts,
    message: shorten(message),
    digest: e.digest && /^[\w@;.-]{1,60}$/.test(e.digest) ? e.digest : undefined,
    version,
  }
}
