/** S6.12: which errors count. What visitors, editors and bots cause is not an error of the server. */
import { APIError, Forbidden, NotFound, ValidationError } from 'payload'
import { describe, expect, it } from 'vitest'
import { isServerError } from '@/plugins/errorLog/isServerError'

const anError = (message: string, extra: object = {}) => Object.assign(new Error(message), extra)
const request = { requestId: 'a', method: 'POST', path: '/api/blog' }

describe('isServerError', () => {
  it.each<[string, unknown]>([
    ['a bug', new TypeError("Cannot read properties of undefined (reading 'title')")],
    ['a broken database', anError('SQLITE_ERROR: no such table: blog')],
    ['an error without a status', new APIError('Something broke')],
    ['our own timeout', anError('The operation was aborted due to timeout', { name: 'TimeoutError' })],
    ['a service that is down', anError('fetch failed', { cause: anError('read ECONNRESET', { code: 'ECONNRESET' }) })],
    ['a log line of a job', 'schedule: publishing failed, trying again'],
    ['Kanidm being down', 'Kanidm OIDC login failed: Kanidm timed out'],
    ['Kanidm refusing our client', 'Kanidm OIDC login failed: Kanidm token exchange failed (401 invalid_client)'],
    ['a failed save through Claude', '[payload-mcp] Error creating resource in blog: Failed query: insert into `blog`'],
    ['a thrown text', 'boom'],
  ])('%s is one', (_, error) => {
    expect(isServerError(error)).toBe(true)
  })

  it.each<[string, unknown]>([
    ['not found', new NotFound()],
    ['not allowed', new Forbidden()],
    ['invalid input', new ValidationError({ errors: [{ message: 'fehlt', path: 'title' }] })],
    ['a too large body', anError('Body exceeded 1 MB limit', { statusCode: 413 })],
    ['a visitor who left while the page was made', anError('aborted', { code: 'ECONNRESET' })],
    ['a closed connection', anError('Premature close', { code: 'ERR_STREAM_PREMATURE_CLOSE' })],
    ['an aborted render', anError('', { name: 'ResponseAborted' })],
    ['an address that cannot be decoded', new URIError('URI malformed')],
    [
      'an action of an old tab or a bot',
      anError('Failed to find Server Action "x". This request might be from an older'),
    ],
    ["Next's own not-found signal", anError('x', { digest: 'NEXT_HTTP_ERROR_FALLBACK;404' })],
    ['a damaged picture', anError('Input buffer contains unsupported image format')],
    ['a refused file', "File type 'text/html' not allowed x.html: Restricted file type detected"],
    ['a picture nobody has', 'File x.jpg for collection media is missing on the disk. Expected path: /x.jpg'],
    ['a cancelled sign-in', 'Kanidm OIDC login failed: access_denied'],
    ['an expired sign-in', 'Kanidm OIDC login failed: Kanidm token exchange failed (400 invalid_grant)'],
    [
      'a wrong entry through Claude',
      '[payload-mcp] Error creating resource in blog: Das folgende Feld ist ungültig: Titel',
    ],
  ])('%s is none', (_, error) => {
    expect(isServerError(error)).toBe(false)
  })

  it('blames a body that is no JSON on the sender, but not an answer a job got', () => {
    const error = new SyntaxError('Unexpected token < in JSON at position 0')
    expect(isServerError(error, request)).toBe(false)
    expect(isServerError(error, { job: 'Kanidm check' })).toBe(true)
  })
})
