/**
 * The one place that decides what of an error may be stored (S6.12): no
 * passwords, tokens or personal data. Messages and paths can contain all of it
 * (SQL values, e-mail addresses, links with tokens), so what looks like data is
 * removed, and what looks like code is kept.
 */

import { textBefore } from '@/lib/textBefore'

const REMOVED = '[entfernt]'
const DOTS = '…'
const MAX_INPUT = 20_000 // the patterns below never see more than this
const MAX_MESSAGE = 500
const MAX_FRAMES = 15
const MAX_FRAME = 300
const MAX_PATH = 200
const MAX_QUERY_NAMES = 8

const SECRET_ENV = /SECRET|TOKEN|PASSWORD|_KEY|NTFY_URL|PING_URL/

/** The server's own secrets, so that they are found wherever an error quotes them. */
export const secretsIn = (env: Record<string, string | undefined>): string[] =>
  Object.entries(env)
    .filter(([name, value]) => SECRET_ENV.test(name) && (value?.length ?? 0) >= 8)
    .map(([, value]) => value as string)
    // the longest first, so that no part of one stays behind
    .sort((a, b) => b.length - a.length)

const withoutSecrets = (text: string, secrets: string[]) =>
  secrets.reduce((t, secret) => t.replaceAll(secret, REMOVED), text)

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi

/** A random string, unlike a slug (lower case with dashes) or an identifier (no digits). */
const looksRandom = (word: string): boolean =>
  (word.length >= 16 && /[a-z]/.test(word) && /[A-Z]/.test(word) && /\d/.test(word)) ||
  word.split(/[-_]/).some((part) => part.length >= 16 && /[a-z]/i.test(part) && (part.match(/\d/g)?.length ?? 0) >= 3)

/** In quotes: `title`, `users.email` or a server path is code, anything else can be content. */
function quoted(whole: string, open: string, inner: string): string {
  if (/^[a-z_$][\w$.-]{0,60}$/.test(inner)) return whole
  if (/^\/[\w./@+-]+$/.test(inner)) return `${open}${inner.replace(/[^/]*$/, DOTS)}${open}`
  return `${open}${DOTS}${open}`
}

const VALUE = `("[^"]*"|'[^']*'|[^\\s,;)}&]+)`
const SENSITIVE = [
  new RegExp(
    `\\b(authorization|cookie|session|token|secret|pass(?:word|wd|wort)?|kennwort|api[-_ ]?key|e-?mail|username)(["']?\\s*[=:]\\s*)(?:(?:bearer|basic)\\s+)?${VALUE}`,
    'gi',
  ),
  // Common words, so only as `code=…`: "code: SQLITE_BUSY" has to stay readable.
  new RegExp(`\\b(code|state|user|name|ip)(=)${VALUE}`, 'gi'),
]
const withoutSensitive = (text: string) =>
  SENSITIVE.reduce((t, re) => t.replace(re, (_, key: string, sep: string) => `${key}${sep}${REMOVED}`), text)

/** Only the server of an address: the rest can hold a login, a token or a secret topic name. */
const withoutUrls = (text: string) =>
  text.replace(/\b(?!file:)[a-z][a-z0-9+.-]{1,20}:\/\/[^\s"'<>`)]+/gi, (url) => {
    const host = URL.canParse(url) ? new URL(url).host : ''
    return `${url.slice(0, url.indexOf(':'))}://${host}/${DOTS}`
  })

export function cleanText(text: string, secrets: string[] = []): string {
  const noSecrets = withoutSecrets(text.slice(0, MAX_INPUT), secrets)
    // Drizzle: "Failed query: insert … values (?, ?)\nparams: <the content>"
    .replace(/\bparams:[\s\S]*$/i, `params: ${REMOVED}`)
    .replace(/\b(bearer|basic)\s+[\w.~+/=-]{6,}/gi, `$1 ${REMOVED}`)
  return (
    withoutSensitive(withoutUrls(noSecrets))
      .replace(/[^\s@<>"'`(),;:=/]{1,64}(?:@|%40)[^\s@<>"'`(),;:/]{1,190}\.[a-z]{2,24}\b/gi, '[E-Mail]')
      .replace(/\?[\w.[\]%-]+=[^\s"')]*/g, `?${DOTS}`)
      .replace(/(?<!\w)(["'“„])((?:(?!["'“”„\n]).){0,2000})(["'”“])/g, quoted)
      .replace(UUID, REMOVED)
      .replace(/[\w-]{16,}/g, (word) => (looksRandom(word) ? REMOVED : word))
      .replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, '[IP]')
      .replace(/(?<![\w:])(?:[0-9a-f]{0,4}:){3,7}[0-9a-f]{0,4}(?![\w:])/gi, '[IP]')
      // phone numbers, IBANs, card numbers
      .replace(/(?:\+|\b)\d(?:[ /-]?\d){7,}\b/g, '[Zahl]')
      .trim()
  )
}

export const shorten = (clean: string): string =>
  clean.length > MAX_MESSAGE ? `${clean.slice(0, MAX_MESSAGE)}${DOTS}` : clean

const FRAME = /^\s*at \S.*(?:\/|node:).*:\d+:\d+\)?$/

/**
 * Only the places in the code. The stack starts with the message again, and
 * every line of that which isn't a place is dropped.
 */
export function cleanStack(stack: string, message: string, secrets: string[] = [], root = process.cwd()): string[] {
  const start = message ? stack.indexOf(message) : -1
  const frames = (start >= 0 ? stack.slice(start + message.length) : stack).slice(0, MAX_INPUT)
  return withoutSecrets(frames, secrets)
    .split('\n')
    .filter((line) => line.length < 1_000 && FRAME.test(line))
    .slice(0, MAX_FRAMES)
    .map((line) =>
      line
        .trim()
        .replace(`(${root}/`, '(')
        .replace(` ${root}/`, ' ')
        .replace(/\?[^:)]*/g, '')
        .slice(0, MAX_FRAME),
    )
}

const decoded = (part: string) => {
  try {
    return decodeURIComponent(part)
  } catch {
    return part
  }
}

/** Segments whose successor is a token or a file name (which can be a person's name). */
const HIDES_NEXT = new Set(['reset', 'verify', 'file', 'media', 'unlock'])

const cleanSegment = (segment: string, before: string | undefined): string => {
  const plain = decoded(segment)
  if (!plain) return ''
  const safe = /^[\w.[\]-]+$/.test(plain) && !looksRandom(plain) && !(plain.length >= 20 && /[A-Z]/.test(plain))
  // Keep known collection and view names after `media`; only files have an extension.
  const isFile = before === 'media' && !/\.\w{2,5}$/.test(plain) ? false : HIDES_NEXT.has(before ?? '')
  return safe && !isFile ? plain : DOTS
}

/** The path as it was requested, but only the names of query parameters, never their values. */
export function cleanPath(path: string, secrets: string[] = []): string {
  const requested = textBefore(withoutSecrets(path.slice(0, 2_000), secrets), '#')
  const address = textBefore(requested, '?')
  const query = textBefore(requested.slice(address.length + 1), '?')
  const segments = address.replace(/^https?:\/\/[^/]*/i, '').split('/')
  const pathname = segments.map((s, i) => cleanSegment(s, segments[i - 1])).join('/') || '/'
  const names = query
    .split('&')
    .map((pair) => decoded(textBefore(pair, '=')))
    .filter((name) => /^[a-z][\w[\].-]{0,39}$/i.test(name) && !looksRandom(name) && name !== '_rsc')
    .slice(0, MAX_QUERY_NAMES)
  const whole = names.length > 0 ? `${pathname}?${names.map((n) => `${n}=${DOTS}`).join('&')}` : pathname
  return whole.slice(0, MAX_PATH)
}
