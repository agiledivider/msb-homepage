import type { ErrorContext } from './context'

/**
 * What visitors, editors or bots cause (not found, not allowed, invalid input,
 * a request they gave up on) is no error of the server (S6.12).
 */

type Loose = {
  name?: unknown
  message?: unknown
  status?: unknown
  statusCode?: unknown
  code?: unknown
  digest?: unknown
}

const GAVE_UP_NAMES = new Set(['AbortError', 'ResponseAborted'])
const GAVE_UP_CODES = new Set(['ERR_STREAM_PREMATURE_CLOSE', 'EPIPE', 'ECONNABORTED'])

/** Errors without a status that only a broken or outdated request causes. */
const BAD_REQUEST = [
  /^Failed to find Server Action/, // a tab from before the last update, or a bot
  /^Invalid Server Actions request/,
  /^(Unexpected end of (form|multipart)|Malformed part header|Malformed content type|Multipart: Boundary not found|Missing Content-Type)/i,
  /^Request is not eligible for file upload/,
  /^Upload timeout for /,
  /^Failed to create URL object from URL/,
  // sharp: the uploaded file is no picture, or a damaged one
  /^(Input (buffer|file) |Vips|.*(premature end|corrupt))/i,
  // Payload's check of uploaded files (checkFileRestrictions.js)
  /^(Invalid or corrupted |Invalid PDF file|Invalid MIME type|File type |SVG file contains)/,
  // Any address under /api/media/file/ gives this one, also for a file that never existed.
  /^File .* is missing on the disk/s,
]

/**
 * The MCP plugin and the Kanidm login log one line for everything, also for
 * input that was refused. Only these signs point to the server.
 */
const ONE_LINE_FOR_ALL = /^(\[payload-mcp\]|Kanidm OIDC login failed)/
const TECHNICAL =
  /SQLITE|Failed query|Cannot (read|set) propert|is not (a function|defined|iterable)|\bE[A-Z]{5,}\b|\bENOSPC\b|fetch failed|timed out|failed \((5\d\d|401)\b/

const statusOf = ({ status, statusCode }: Loose) => [status, statusCode].find((s) => typeof s === 'number')

export function isServerError(error: unknown, context?: ErrorContext): boolean {
  const e: Loose = typeof error === 'object' && error !== null ? error : { message: String(error) }
  const message = typeof e.message === 'string' ? e.message : ''
  const status = statusOf(e)
  const inRequest = context !== undefined && 'path' in context

  if (typeof status === 'number' && status < 500) return false
  if (typeof e.digest === 'string' && /^(NEXT_|DYNAMIC_|BAILOUT_)/.test(e.digest)) return false
  if (GAVE_UP_NAMES.has(String(e.name)) || GAVE_UP_CODES.has(String(e.code))) return false
  if (e.code === 'ECONNRESET' && /^(aborted|socket hang up|read ECONNRESET)$/.test(message)) return false
  if (e.name === 'URIError') return false
  // A body that isn't JSON; the same from a job is an answer we got.
  if (inRequest && e.name === 'SyntaxError' && /JSON/.test(message)) return false
  if (BAD_REQUEST.some((pattern) => pattern.test(message))) return false
  return !ONE_LINE_FOR_ALL.test(message) || TECHNICAL.test(message)
}
