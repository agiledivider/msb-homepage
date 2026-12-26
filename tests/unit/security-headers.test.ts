/**
 * S2.3: the app and both static adapters send the same security headers, and
 * nginx doesn't lose them in locations that set their own add_header.
 */
import { describe, expect, it } from 'vitest'
import { textBefore } from '@/lib/textBefore'
import { htaccess, nginxConf } from '../../scripts/publish-static'
import { PRETIX_ORIGIN } from '../../src/lib/pretixOrigin.mjs'
import { contentSecurityPolicy, securityHeaders } from '../../src/lib/securityHeaders.mjs'
import { SPACE_API } from '../../src/lib/spaceState'

const keys = (dev: boolean) => securityHeaders({ dev }).map((h) => h.key)

describe('security headers', () => {
  it('protect against framing, sniffing and downgrade in production', () => {
    expect(keys(false)).toEqual(
      expect.arrayContaining([
        'Content-Security-Policy',
        'X-Frame-Options',
        'X-Content-Type-Options',
        'Strict-Transport-Security',
      ]),
    )
    const csp = contentSecurityPolicy()
    expect(csp).toContain("frame-ancestors 'self'")
    expect(csp).toContain("object-src 'none'")
    expect(csp).not.toContain('unsafe-eval')
  })

  it('keep browsers away from the status host: the server fetches the state (S1.8)', () => {
    const csp = contentSecurityPolicy()
    expect(csp).not.toContain(new URL(SPACE_API).origin)
  })

  it("allow the Verein's pretix for the embedded order form, and nothing else from outside (S5.4)", () => {
    const directives = Object.fromEntries(
      contentSecurityPolicy()
        .split('; ')
        .map((d) => [d.split(' ')[0], d]),
    )
    for (const name of ['script-src', 'style-src', 'connect-src', 'frame-src', 'form-action']) {
      expect(directives[name]).toContain(PRETIX_ORIGIN)
      expect(directives[name].replace(PRETIX_ORIGIN, '')).not.toMatch(/https?:\/\//)
    }
    expect(directives['frame-ancestors']).not.toContain(PRETIX_ORIGIN)
    expect(directives['default-src']).toBe("default-src 'self'")
  })

  it('leave HSTS out and allow HMR in development', () => {
    expect(keys(true)).not.toContain('Strict-Transport-Security')
    expect(contentSecurityPolicy({ dev: true })).toContain("'unsafe-eval'")
  })

  it('reach every nginx location that sets its own add_header', () => {
    const conf = nginxConf([])
    const locations = conf.split(/\n\s*location /).slice(1)
    const withOwnHeaders = locations.filter((l) => textBefore(l, '\n    }').includes('add_header Cache-Control'))
    expect(withOwnHeaders.length).toBeGreaterThan(0)
    for (const l of withOwnHeaders) expect(l.split('\n    }')[0]).toContain('add_header Content-Security-Policy')
    expect(conf.split('location /')[0]).toContain('add_header X-Frame-Options "SAMEORIGIN" always;')
  })

  it('are set by Apache on every response', () => {
    const conf = htaccess([])
    for (const key of keys(false)) expect(conf).toContain(`Header always set ${key} "`)
  })
})
