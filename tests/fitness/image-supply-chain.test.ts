/**
 * Fitness: the images and CI run only code we decided to trust (S2.14), in
 * exactly the version we decided on (S2.17, docs/UPDATES.md).
 *
 * - Install scripts run only for the packages in `allowBuilds`.
 * - Every tool an image build downloads is checked against a pinned checksum.
 * - Images, packages and CI steps name an exact version, so nothing changes
 *   without a commit, and Renovate can propose each newer one.
 * - A new npm version waits a day before pnpm installs it (S6.5).
 * - One Node major everywhere, and one version of each image named in two places.
 * - Every ignored vulnerability has a reason and an end date.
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
const composeFiles = list('.', /^docker-compose(\.\w+)?\.yml$/)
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
    // `go build` checks modules against go.sum; `go install`/`go get` with a version don't.
    if (/\bgo (install|get|run)\b|\bapk add\b/.test(line)) return true
    // Debian packages: scripts/install-apt.sh takes them from a fixed day
    if (/\bapt(-get)? (-\S+ )*install\b/.test(line)) return true
    return /\b(curl|wget)\b[^|&;]*https?:\/\/(?!localhost)|\bcorepack\b|\bnpx\b(?!\s*\/|\s*$)|\bnpm (i|install|exec)\b/.test(
      line.replace(/\/usr\/local\/bin\/\w+/g, ''),
    )
  })

/** The version behind `image:` in a file, e.g. every nginx tag it names. */
const tags = (file: string, image: string) =>
  [...read(file).matchAll(new RegExp(`\\b${image}:([\\w.-]+)`, 'g'))].map((m) => m[1])

/** Every image a file starts from: Dockerfile FROM and syntax lines, compose services. */
const imageRefs = (file: string) => {
  const text = read(file)
  const stages = [...text.matchAll(/^FROM .* AS (\S+)$/gm)].map((m) => m[1])
  return [...text.matchAll(/^(?:FROM (?:--platform=\S+ )?|# syntax=|\s+image: )(\S+)/gm)]
    .map((m) => m[1] ?? '')
    .filter((ref) => !stages.includes(ref))
}
/** Our own images are meant to float: CI moves `latest` once the gate is green. */
const isOurs = (ref: string) => /^(\$\{\w+:-)?(ghcr\.io\/agiledivider\/)?msb-/.test(ref)
const EXACT_IMAGE = /^[\w./-]+:v?\d+\.\d+\.\d+[\w.-]*@sha256:[0-9a-f]{64}$/
const EXACT_VERSION = /^\d+\.\d+\.\d+$/

const scriptsWithImages = ['scripts/publisher-server.ts', 'scripts/backup/check.sh', 'scripts/security-scan.sh']
const imagesInScripts = scriptsWithImages.map(
  (f) => /(?:nginx|restic\/restic|aquasec\/trivy):[^\s']+/.exec(read(f))?.[0] ?? `none in ${f}`,
)
const allImages = [...dockerfiles, ...composeFiles]
  .flatMap(imageRefs)
  .filter((ref) => !isOurs(ref))
  .concat(imagesInScripts)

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
    expect(uncheckedDownloads('RUN go install example.org/tool@v1.0.0')).toHaveLength(1)
    expect(uncheckedDownloads('RUN apt-get update && apt-get install -y curl')).toHaveLength(1)
    expect(uncheckedDownloads('RUN apk add --no-cache curl')).toHaveLength(1)
    expect(uncheckedDownloads('RUN CGO_ENABLED=0 go build -o /crane example.org/crane')).toEqual([])
    expect(uncheckedDownloads(`ADD --checksum=sha256:${hash} \\\n  https://x.org/t.tgz /t.tgz`)).toEqual([])
    expect(uncheckedDownloads('HEALTHCHECK CMD wget -q -O /dev/null http://localhost/ || exit 1')).toEqual([])
  })

  it('pins pnpm with its checksum (scripts/install-pnpm.mjs checks it)', () => {
    expect(JSON.parse(read('package.json')).packageManager).toMatch(/^pnpm@\d+\.\d+\.\d+\+sha512\.[0-9a-f]{128}$/)
  })

  it('has no install scripts of its own: the image builds install without them (S6.13)', () => {
    const own = Object.keys(JSON.parse(read('package.json')).scripts)
    expect(own.filter((name) => /^(pre|post)?(install|prepare)$/.test(name))).toEqual([])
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

  it('names every image by exact version and digest', () => {
    expect(allImages.length).toBeGreaterThan(10)
    expect(
      allImages.filter((ref) => !EXACT_IMAGE.test(ref)),
      'write name:1.2.3@sha256:… (docs/UPDATES.md)',
    ).toEqual([])
  })

  it('names each image in one version only', () => {
    const refs = [...new Set(allImages)]
    const names = refs.map((ref) => ref.split(':')[0])
    expect(names, refs.join('\n')).toEqual([...new Set(names)])
  })

  it('checks backups with the restic version that wrote them', () => {
    const built = /github\.com\/restic\/restic v(\S+)/.exec(read('tools/restic/go.mod'))?.[1]
    expect(tags('scripts/backup/check.sh', 'restic/restic')).toEqual([built])
  })

  it('scans with the same Trivy version by hand as every day', () => {
    const daily = /setup-trivy@.*\n\s+with:\n\s+version: v(\S+)/.exec(read('.github/workflows/audit.yml'))?.[1]
    expect(tags('scripts/security-scan.sh', 'aquasec/trivy')).toEqual([daily])
  })

  it('lets new npm versions wait a day, but not an urgent security update', () => {
    const settings = read('pnpm-workspace.yaml')
    expect(Number(/^minimumReleaseAge: (\d+)$/m.exec(settings)?.[1])).toBeGreaterThanOrEqual(24 * 60)
    // strict would refuse the update itself; without Renovate's entry, CI would refuse its lockfile
    expect(settings).toMatch(/^minimumReleaseAgeStrict: false$/m)
    expect(JSON.parse(read('renovate.json')).toolSettings.minimumReleaseAgeExcludeSecurityUpdates).toBe(true)
    // `trustLockfile` skips the check; an exception names versions, not a whole package
    expect(settings).not.toMatch(/^trustLockfile: true/m)
    const exceptions = /^minimumReleaseAgeExclude:\n((?: +.*\n?)+)/m.exec(settings)?.[1] ?? ''
    const entries = [...exceptions.matchAll(/^\s*- *['"]?([^'"#\n]+?)['"]?\s*$/gm)].map((m) => m[1] ?? '')
    expect(entries.filter((entry) => !/^@?[^@]+@\d/.test(entry))).toEqual([])
  })

  it('names exact npm versions, overrides included', () => {
    const { dependencies, devDependencies } = JSON.parse(read('package.json'))
    const overrides = /^overrides:\n((?: .*\n)+)/m.exec(read('pnpm-workspace.yaml'))?.[1] ?? ''
    const versions = [
      ...Object.entries<string>({ ...dependencies, ...devDependencies }),
      ...[...overrides.matchAll(/^ {2}'?([^#\s'][^']*)'?: (\S+)$/gm)].map((m) => [m[1], m[2]] as const),
    ]
    expect(versions.length).toBeGreaterThan(35)
    expect(versions.filter(([, version]) => !EXACT_VERSION.test(version ?? ''))).toEqual([])
  })

  it.each(workflows)('%s names exact versions of its actions, runner and tools', (file) => {
    const text = read(file)
    const values = (key: string) => [...text.matchAll(new RegExp(`\\b${key}: *(\\S+)`, 'g'))].map((m) => m[1] ?? '')
    expect(values('uses').filter((v) => !/^[\w./-]+@[0-9a-f]{40}$/.test(v))).toEqual([])
    expect(values('runs-on').filter((v) => !/^ubuntu-\d+\.\d+$/.test(v))).toEqual([])
    expect(values('(?:node-)?version').filter((v) => !/^v?\d+\.\d+\.\d+$/.test(v))).toEqual([])
  })

  it('lets Renovate find the images named in scripts', () => {
    const [manager] = JSON.parse(read('renovate.json')).customManagers
    const patterns = manager.managerFilePatterns.map((p: string) => new RegExp(p.slice(1, -1)))
    for (const file of scriptsWithImages) {
      expect(patterns.some((p: RegExp) => p.test(file))).toBe(true)
      expect(read(file)).toMatch(new RegExp(manager.matchStrings[0]))
    }
  })

  it('gives a reason and an end date for everything the image scan ignores', () => {
    const entries = read('.trivyignore.yaml')
      .split(/^ {2}- id: /m)
      .slice(1)
    for (const entry of entries) {
      expect(entry).toMatch(/^ {4}statement: *\S/m)
      expect(entry).toMatch(/^ {4}expired_at: \d{4}-\d{2}-\d{2}$/m)
    }
    // Only this list has end dates, so whatever the package check ignores is in it too.
    const ids = entries.map((entry) => entry.split('\n')[0])
    const inPackageCheck = [...read('pnpm-workspace.yaml').matchAll(/^\s*- (GHSA-[\w-]+)/gm)].map((m) => m[1])
    expect(ids).toEqual(expect.arrayContaining(inPackageCheck))
  })

  it('gives a reason for every ignored advisory', () => {
    const bare = [...read('pnpm-workspace.yaml').matchAll(/^(.*)\n\s*- (GHSA-[\w-]+)/gm)]
      .filter(([, before]) => !before?.trim().startsWith('#'))
      .map((m) => m[2])
    expect(bare, 'write above it why it does not apply here').toEqual([])
  })
})
