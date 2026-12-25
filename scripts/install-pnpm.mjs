#!/usr/bin/env node
/**
 * install-pnpm.mjs — install the pnpm that package.json's "packageManager" names,
 * after checking it against the SHA-512 pinned there (`pnpm@<version>+sha512.<hex>`).
 *
 *   node scripts/install-pnpm.mjs <package.json> <target dir>   # → <target dir>/bin/pnpm.mjs
 *
 * For the image builds only: Node images have no corepack since Node 25, and
 * npm would trust whatever the registry serves. A missing or wrong checksum
 * stops the build before anything is unpacked (S2.14).
 */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const [manifest, target] = process.argv.slice(2)
if (!manifest || !target) throw new Error('usage: install-pnpm.mjs <package.json> <target dir>')

const { packageManager } = JSON.parse(readFileSync(manifest, 'utf8'))
const pin = /^pnpm@(\d+\.\d+\.\d+)\+sha512\.([0-9a-f]{128})$/.exec(packageManager ?? '')
if (!pin) throw new Error(`packageManager must be "pnpm@<version>+sha512.<hex>", got "${packageManager}"`)
const [, version, expected] = pin

const res = await fetch(`https://registry.npmjs.org/pnpm/-/pnpm-${version}.tgz`, {
  signal: AbortSignal.timeout(60_000),
})
if (!res.ok) throw new Error(`pnpm ${version}: download failed with HTTP ${res.status}`)
const archive = Buffer.from(await res.arrayBuffer())
const actual = createHash('sha512').update(archive).digest('hex')
if (actual !== expected)
  throw new Error(`pnpm ${version}: checksum mismatch\n  expected ${expected}\n  got      ${actual}`)

const tmp = mkdtempSync(path.join(tmpdir(), 'pnpm-'))
try {
  const file = path.join(tmp, 'pnpm.tgz')
  writeFileSync(file, archive)
  mkdirSync(target, { recursive: true })
  execFileSync('tar', ['-xzf', file, '-C', target, '--strip-components=1'])
} finally {
  rmSync(tmp, { recursive: true, force: true })
}
console.log(`pnpm ${version} installed, checksum ok`)
