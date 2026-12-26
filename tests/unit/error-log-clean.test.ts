/** S6.12: what of an error may be stored. No passwords, no tokens, no personal data, but still enough to find the cause. */
import { describe, expect, it } from 'vitest'
import { cleanPath, cleanStack, cleanText, secretsIn } from '@/plugins/errorLog/clean'

const JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJpZCI6MSwiZW1haWwiOiJhQGIuZGUifQ.s5dGk3bQ1Zx-9aB_cD'
const SHARE_TOKEN = 'q8Zr1xVb3NfK7LmWc2TsYh5Dg9Jp4RuA'

describe('error texts lose everything that can be personal or secret', () => {
  it.each([
    ['e-mail address', 'No role for erika.muster+cms@example.org found', ['erika', 'example.org']],
    ['e-mail address in a URL', 'bad value erika%40example.org', ['erika']],
    [
      'SQL values',
      'Failed query: insert into `blog` (`title`) values (?)\nparams: Erika Muster,Zeile 1\nZeile 2',
      ['Erika', 'Zeile'],
    ],
    ['quoted content', 'Unexpected token \'M\', "Max Muster, geb. 1980" is not valid JSON', ['Max', '1980']],
    ['quoted name', "No contact 'Erika' here", ['Erika']],
    ['German quotes', 'Der Beitrag „Sommerfest bei Erika“ fehlt', ['Sommerfest', 'Erika']],
    ['password', 'login failed, password=hunter2x and more', ['hunter2x']],
    ['password in JSON', 'body {"email":"x","password":"hunter 2x"}', ['hunter']],
    ['bearer token', 'Authorization: Bearer abc.def-ghi', ['abc.def-ghi']],
    ['JWT', `refused ${JWT}`, [JWT.split('.')[1], 's5dGk3bQ1Zx']],
    ['OAuth code', 'callback code=4/0AY0e-g7 state=xyz', ['0AY0e', 'xyz']],
    ['login in a URL', 'connect to https://falk:geheim@db.example/x failed', ['falk', 'geheim']],
    ['token in a URL', `GET https://api.example/t/${SHARE_TOKEN}?key=abc failed`, [SHARE_TOKEN, 'abc']],
    ['ntfy topic', 'Failed to parse https://ntfy.sh/msb-backup-0123', ['msb-backup']],
    ['random string', `share ${SHARE_TOKEN} expired`, [SHARE_TOKEN]],
    ['hex token', 'reset 9f86d081884c7d659a2feaa0c55ad015a3bf4f1b used', ['9f86d081']],
    ['UUID', 'session 3f2504e0-4f89-41d3-9a0c-0305e82c3301 gone', ['3f2504e0']],
    ['IPv4', 'connect ECONNREFUSED 192.168.178.46:443', ['192.168']],
    ['IPv6', 'connect ECONNREFUSED 2001:db8:0:0:1:0:0:1', ['2001:db8']],
    ['phone number', 'call +49 228 1234567 now', ['228', '1234567']],
    ['IBAN', 'DE89 3704 0044 0532 0130 00 invalid', ['3704 0044']],
    ['file name of a person', "ENOENT: open '/app/public/media/Erika-Muster.jpg'", ['Erika']],
  ])('%s', (_, text, gone) => {
    const clean = cleanText(text)
    for (const part of gone) expect(clean).not.toContain(part)
  })

  it.each([
    'SQLITE_ERROR: no such table: blog',
    "Cannot read properties of undefined (reading 'title')",
    'code: SQLITE_BUSY: database is locked',
    'UNIQUE constraint failed: users.email',
    "can't open it, doesn't exist",
    'ENOSPC: no space left on device, write',
    'connect ETIMEDOUT',
  ])('keeps what helps: %s', (text) => {
    expect(cleanText(text)).toBe(text)
  })

  it('keeps the server of an address and the folder of a file', () => {
    expect(cleanText('GET https://idm.example.org/oauth2/token?x=1 failed')).toBe(
      'GET https://idm.example.org/… failed',
    )
    expect(cleanText("open '/app/public/media/x.jpg'")).toBe("open '/app/public/media/…'")
  })

  it("removes the server's own secrets, wherever they stand", () => {
    const secrets = secretsIn({ PAYLOAD_SECRET: 'ganz-geheimer-wert', NODE_ENV: 'production', PUBLISH_TOKEN: 'x' })
    expect(secrets).toEqual(['ganz-geheimer-wert'])
    expect(cleanText('ERR ganz-geheimer-wert!', secrets)).toBe('ERR [entfernt]!')
    expect(cleanPath('/x/ganz-geheimer-wert', secrets)).not.toContain('geheimer')
  })

  it('stays fast on a huge or hostile text', () => {
    const started = performance.now()
    for (const part of ['a@', '"', "'a ", '1:', '1 ', 'at (', 'x://', 'params', 'a-', '?a=', 'Bearer '])
      cleanText(part.repeat(200_000))
    expect(performance.now() - started).toBeLessThan(3_000)
  })
})

describe('stacks', () => {
  const stack = [
    'Error: Erika Muster',
    'at home, 12:30:11',
    '    at render (/app/.next/server/chunks/ssr/_a1._.js:1:2345)',
    '    at async Page (/app/.next/server/app/(frontend)/blog/[slug]/page.js:2:10)',
    '    at async /app/.next/server/chunks/_b2._.js:3:4',
    '    at file:///app/x.mjs?secret=abc:3:4',
    '    at node:internal/process/task_queues:105:5',
  ].join('\n')

  it('hold only places in the code', () => {
    expect(cleanStack(stack, 'Erika Muster\nat home, 12:30:11', [], '/app')).toEqual([
      'at render (.next/server/chunks/ssr/_a1._.js:1:2345)',
      'at async Page (.next/server/app/(frontend)/blog/[slug]/page.js:2:10)',
      'at async .next/server/chunks/_b2._.js:3:4',
      'at file:///app/x.mjs:3:4',
      'at node:internal/process/task_queues:105:5',
    ])
  })
})

describe('paths', () => {
  it.each([
    ['/', '/'],
    ['/events/lasercutter-kurs-2027-01', '/events/lasercutter-kurs-2027-01'],
    ['/suche?q=Erika+Muster&seite=2&_rsc=1abc', '/suche?q=…&seite=…'],
    [`/preview/link?t=${SHARE_TOKEN}`, '/preview/link?t=…'],
    [`/admin/reset/${SHARE_TOKEN}`, '/admin/reset/…'],
    ['/admin/reset/abc', '/admin/reset/…'],
    ['/api/users/verify/9f86d081884c7d659a2f', '/api/users/verify/…'],
    ['/api/media/file/Erika-Muster.jpg', '/api/media/file/…'],
    ['/media/Erika-Muster.jpg', '/media/…'],
    ['/api/blog/12?depth=1', '/api/blog/12?depth=…'],
    ['/admin/collections/media/7', '/admin/collections/media/7'],
    ['/x/erika@example.org', '/x/…'],
    ['/x/erika%40example.org?erika@example.org=1', '/x/…'],
    ['/x/%E0%A4%A', '/x/…'],
  ])('%s → %s', (path, clean) => {
    expect(cleanPath(path)).toBe(clean)
  })
})
