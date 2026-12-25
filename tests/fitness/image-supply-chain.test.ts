/**
 * Fitness: the images and CI run only code we decided to trust (S2.14).
 *
 * - Install scripts run only for the packages in `allowBuilds`.
 * - Every tool an image build downloads is checked against a pinned checksum.
 * - One Node major everywhere, and one version of each tool named in two places.
 */
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = path.resolve(import.meta.dirname, '../..')
const read = (file: string) => readFileSync(path.join(ROOT, file), 'utf8')
const list = (dir: string, name: RegExp) =>
  readdirSync(path.join(ROOT, dir), { withFileTypes: true })
    .filter((e) => e.isFile() && name.test(e.name))
    .map((e) => path.join(dir, e.name))

const dockerfiles = list('.', /^Dockerfile(\.\w+)?$/)
const workflows = list('.github/workflows', /\.ya?ml$/)
const shellScripts = [...list('scripts', /\.sh$/), ...list('scripts/backup', /\.sh$/)]

/** One line per instruction: comments dropped, continuation lines joined. */
const instructions = (dockerfile: string) =>
  dockerfile
    .replace(/^\s*#.*\n/gm, '')
    .replace(/\\\n/g, ' ')
    .split('\n')

const uncheckedDownloads = (dockerfile: string) =>
  instructions(dockerfile).filter((line) => {
    if (/^ADD\b.*\b(https?|git):\/\//.test(line)) return !/--checksum=sha256:[0-9a-f]{64}\s/.test(line)
    return /\b(curl|wget)\b[^|&;]*https?:\/\/(?!localhost)|\bcorepack\b|\bnpx\b(?!\s*\/|\s*$)|\bnpm (i|install|exec)\b/.test(
      line.replace(/\/usr\/local\/bin\/\w+/g, ''),
    )
  })

/** The version behind `image:` in a file, e.g. every nginx tag it names. */
const tags = (file: string, image: string) =>
  [...read(file).matchAll(new RegExp(`\\b${image}:([\\w.-]+)`, 'g'))].map((m) => m[1])

describe('image supply chain (fitness)', () => {
  it('finds the files', () => {
    expect(dockerfiles).toHaveLength(4)
    expect(workflows.length).toBeGreaterThan(1)
    expect(shellScripts.length).toBeGreaterThan(5)
  })

  it.each([...dockerfiles, ...workflows, ...shellScripts, 'package.json', 'pnpm-workspace.yaml'])(
    '%s keeps the install-script allowlist',
    (file) => {
      expect(read(file)).not.toMatch(/dangerously-?allow-?all-?builds/i)
    },
  )

  it.each(dockerfiles)('%s downloads nothing without a pinned checksum', (file) => {
    expect(uncheckedDownloads(read(file)), 'use ADD --checksum=sha256:… (see Dockerfile.publisher)').toEqual([])
  })

  it('recognises an unchecked download', () => {
    const hash = 'a'.repeat(64)
    expect(uncheckedDownloads('RUN apt-get update \\\n  && curl -sSL "https://x.org/t.tgz" | tar -xz')).toHaveLength(1)
    expect(uncheckedDownloads('ADD https://x.org/t.tgz /t.tgz')).toHaveLength(1)
    expect(uncheckedDownloads('RUN npm install -g pnpm')).toHaveLength(1)
    expect(uncheckedDownloads(`ADD --checksum=sha256:${hash} \\\n  https://x.org/t.tgz /t.tgz`)).toEqual([])
    expect(uncheckedDownloads('HEALTHCHECK CMD wget -q -O /dev/null http://localhost/ || exit 1')).toEqual([])
  })

  it('pins pnpm with its checksum (scripts/install-pnpm.mjs checks it)', () => {
    expect(JSON.parse(read('package.json')).packageManager).toMatch(/^pnpm@\d+\.\d+\.\d+\+sha512\.[0-9a-f]{128}$/)
  })

  it('uses one Node major in images, CI, types, engines and docs', () => {
    const pkg = JSON.parse(read('package.json'))
    const found = [
      ...dockerfiles.flatMap((f) => tags(f, 'node').map((tag) => [f, tag])),
      ...workflows.flatMap((f) =>
        [...read(f).matchAll(/node-version: *['"]?(\S+?)['"]?(?=\s)/g)].map((m) => [f, m[1]]),
      ),
      ['@types/node', pkg.devDependencies['@types/node']],
      ['engines', pkg.engines.node],
      ['docs/stack.md', /\| runtime \| Node (\d+)/.exec(read('docs/stack.md'))?.[1] ?? 'missing'],
    ].map(([where, version]) => `${where}: ${/\d+/.exec(version)?.[0]}`)
    expect(found.length).toBeGreaterThanOrEqual(9)
    expect(new Set(found.map((f) => f.split(': ')[1])), found.join('\n')).toHaveLength(1)
  })

  it('names one nginx and one restic version', () => {
    const nginx = ['Dockerfile.static', 'docker-compose.yml', 'scripts/publisher-server.ts'].map(
      (f) => tags(f, 'nginx')[0],
    )
    const restic = ['Dockerfile.backup', 'scripts/backup/check.sh'].map((f) => tags(f, 'restic/restic')[0])
    expect(new Set(nginx), nginx.join(', ')).toHaveLength(1)
    expect(new Set(restic), restic.join(', ')).toHaveLength(1)
  })

  it('gives a reason for every ignored advisory', () => {
    const bare = [...read('pnpm-workspace.yaml').matchAll(/^(.*)\n\s*- (GHSA-[\w-]+)/gm)]
      .filter(([, before]) => !before?.trim().startsWith('#'))
      .map((m) => m[2])
    expect(bare, 'write above it why it does not apply here').toEqual([])
  })
})
