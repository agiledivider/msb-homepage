/**
 * Fitness (S2.7): the CMS gate in deploy/Caddyfile.example keeps /admin and /api
 * behind a Kanidm session, with exactly the open paths the public site and
 * Claude need, and the app can't be reached around the gate.
 *
 * The gate itself (Caddy forward_auth + oauth2-proxy) was proven end to end in
 * Docker; this test catches edits that quietly widen or break it.
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { STATS_ENDPOINT } from '@/components/StatsBeacon'

const ROOT = path.resolve(import.meta.dirname, '../..')
const caddyfile = readFileSync(path.join(ROOT, 'deploy/Caddyfile.example'), 'utf8')
const compose = readFileSync(path.join(ROOT, 'docker-compose.prod.yml'), 'utf8')

// What may pass without a session, and why. Adding to this list opens a CMS door to everyone.
const OPEN: Record<string, string> = {
  '/api/media/file/*': 'images and PDFs on the public pages',
  [STATS_ENDPOINT]: 'page-view beacon (S5.11)',
  '/api/mcp': 'Claude, protected by its AI key',
  '/api/mcp/*': 'Claude, protected by its AI key',
}

/** The words after `not path` inside the @cms matcher. */
function openPaths(): string[] {
  const block = caddyfile.match(/@cms\s*\{([^}]*)\}/)?.[1] ?? ''
  const line = block.match(/^\s*not path (.+)$/m)?.[1] ?? ''
  return line.trim().split(/\s+/).filter(Boolean)
}

describe('CMS gate (fitness)', () => {
  it('gates the whole admin and API', () => {
    const block = caddyfile.match(/@cms\s*\{([^}]*)\}/)?.[1] ?? ''
    expect(block).toMatch(/^\s*path \/admin \/admin\/\* \/api\/\*\s*$/m)
  })

  it('leaves open exactly the listed paths', () => {
    expect(openPaths().sort()).toEqual(Object.keys(OPEN).sort())
  })

  it('asks the gate before the app for @cms requests', () => {
    const cms = caddyfile.slice(caddyfile.indexOf('handle @cms'))
    expect(cms.indexOf('forward_auth msb-gate:4180')).toBeGreaterThan(-1)
    expect(cms.indexOf('forward_auth')).toBeLessThan(cms.indexOf('reverse_proxy msb-web:3000'))
  })

  it('publishes the app port on localhost only', () => {
    expect(compose).toMatch(/- '127\.0\.0\.1:\$\{PORT:-3000\}:3000'/)
    expect(compose).not.toMatch(/- '\$\{PORT:-3000\}:3000'/)
  })

  it('pins the gate image', () => {
    expect(compose).toMatch(/image: quay\.io\/oauth2-proxy\/oauth2-proxy:v\d+\.\d+\.\d+@sha256:[0-9a-f]{64}\n/)
  })
})
