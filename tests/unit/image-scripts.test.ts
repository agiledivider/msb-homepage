/**
 * The two scripts that keep the images small and their layers stable (S6.13).
 * Whether an image still runs is tried by the image builds, not here.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, lstatSync, mkdirSync, mkdtempSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { fixTimes, partOf, splitNext } from '../../scripts/stable-layers.mjs'
import { neededButRemoved, ruleFor } from '../../scripts/trim-modules.mjs'

const PNPM = 'node_modules/.pnpm/some-package@1.0.0/node_modules'

const aTree = (files: Record<string, string>) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'msb-image-test-'))
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, name)), { recursive: true })
    writeFileSync(path.join(dir, name), content)
  }
  return dir
}
const time = (...parts: string[]) => lstatSync(path.join(...parts)).mtimeMs
const aMap = (...sources: string[]) => JSON.stringify({ version: 3, sources, mappings: '' })

describe('trim-modules: what an image leaves out', () => {
  it.each([
    ['next/dist/server/next.js.map', true, true],
    ['next/dist/docs/01-app/index.md', true, true],
    ['monaco-editor/esm/vs/editor/editor.main.js', true, true],
    ['monaco-editor/esm/vs/editor/editor.api.d.ts', false, true],
    ['payload/dist/index.d.ts', false, true],
    ['@next/swc-linux-x64-gnu/next-swc.linux-x64-gnu.node', false, true],
    ['@typescript/typescript-linux-x64/lib/tsc', false, true],
    ['@next/safe-image-optimization-linux-x64-gnu/index.js', false, true],
    // needed at runtime: the MCP plugin's TypeScript, sharp, the database, the start itself
    ['typescript/lib/typescript.js', false, false],
    ['@img/sharp-linux-x64/lib/sharp-linux-x64.node', false, false],
    ['@libsql/linux-x64-gnu/index.node', false, false],
    ['@next/safe-image-optimization/dist/index.js', false, false],
    ['next/dist/bin/next', false, false],
    ['next/LICENSE.md', false, false],
  ])('%s: build %s, runtime %s', (file, build, runtime) => {
    const inModules = path.join(PNPM, file)
    expect([Boolean(ruleFor('build', inModules)), Boolean(ruleFor('runtime', inModules))]).toEqual([build, runtime])
  })

  it('deletes the files, but nothing behind a link', () => {
    const dir = aTree({ 'store/kept.js.map': '', 'node_modules/a/index.js': '', 'node_modules/a/index.js.map': '' })
    symlinkSync(path.join(dir, 'store'), path.join(dir, 'node_modules/linked'))
    execFileSync(process.execPath, ['scripts/trim-modules.mjs', 'runtime', path.join(dir, 'node_modules')])
    expect(existsSync(path.join(dir, 'node_modules/a/index.js'))).toBe(true)
    expect(existsSync(path.join(dir, 'node_modules/a/index.js.map'))).toBe(false)
    expect(existsSync(path.join(dir, 'store/kept.js.map'))).toBe(true)
  })

  it('names a file that the server needs and the image would lack', () => {
    const trace = (...files: string[]) =>
      aTree({ '.next/server/app/page.js.nft.json': JSON.stringify({ files: files.map((f) => `../../../${f}`) }) })
    const fine = trace(`${PNPM}/sharp/dist/index.js`, `${PNPM}/sharp/dist/index.d.cts`)
    expect(neededButRemoved(path.join(fine, '.next'))).toEqual([])
    const broken = trace(`${PNPM}/@next/swc-linux-x64-gnu/index.node`)
    expect(neededButRemoved(path.join(broken, '.next'))).toEqual([
      path.join(broken, PNPM, '@next/swc-linux-x64-gnu/index.node'),
    ])
    // No list at all means the check would check nothing.
    expect(() => neededButRemoved(aTree({ 'server/page.js': '' }))).toThrow(/no needed packages/)
  })
})

describe('stable-layers: the same files give the same layer', () => {
  it('gives equal trees equal times, whenever they were written', () => {
    const files = { 'a.txt': 'one', 'sub/b.txt': 'two' }
    const [first, second] = [aTree(files), aTree(files)]
    utimesSync(path.join(second, 'a.txt'), 1, 1)
    for (const dir of [first, second]) {
      symlinkSync('a.txt', path.join(dir, 'link'))
      fixTimes(dir)
    }
    for (const name of ['', 'a.txt', 'sub', 'sub/b.txt', 'link']) expect(time(first, name)).toBe(time(second, name))
  })

  it('gives a changed file of the same size another time, or browsers would keep the old one', () => {
    const [before, after] = [aTree({ 'video.vtt': 'Hallo' }), aTree({ 'video.vtt': 'Hallu' })]
    for (const dir of [before, after]) fixTimes(dir)
    expect(time(before, 'video.vtt')).not.toBe(time(after, 'video.vtt'))
  })

  it.each([
    ['packages', ['../../node_modules/.pnpm/pino@9/node_modules/pino/pino.js', 'turbopack:///[turbopack]/runtime.ts']],
    ['cms', ['../../node_modules/payload/dist/index.js', '../../src/payload.config.ts']],
    ['site', ['../../node_modules/react/index.js', '../../src/components/Article.tsx']],
    ['site', []],
  ])('puts a chunk into %s by its sources', (part, sources) => {
    expect(partOf(sources)).toBe(part)
  })

  it('splits .next without losing a file', () => {
    const files = {
      BUILD_ID: 'x',
      'static/media/font.woff2': 'f',
      'server/chunks/lib.js': '1',
      'server/chunks/lib.js.map': aMap('../node_modules/a/a.js'),
      'server/chunks/ssr/cms.js': '2',
      'server/chunks/ssr/cms.js.map': JSON.stringify({ sections: [{ map: { sources: ['/src/payload.config.ts'] } }] }),
      'server/chunks/page.js': '3',
      'server/chunks/page.js.map': aMap('../src/app/page.tsx'),
      'server/chunks/no-map.js': '4',
    }
    const dir = aTree(Object.fromEntries(Object.entries(files).map(([name, text]) => [`.next/${name}`, text])))
    splitNext(path.join(dir, '.next'), path.join(dir, 'layers'))
    const partWith = (name: string) =>
      ['packages', 'cms', 'site'].filter((part) => existsSync(path.join(dir, `layers/next-${part}/app/.next`, name)))
    expect(Object.keys(files).map((name) => [name, ...partWith(name)])).toEqual([
      ['BUILD_ID', 'site'],
      ['static/media/font.woff2', 'packages'],
      ['server/chunks/lib.js', 'packages'],
      ['server/chunks/lib.js.map', 'packages'],
      ['server/chunks/ssr/cms.js', 'cms'],
      ['server/chunks/ssr/cms.js.map', 'cms'],
      ['server/chunks/page.js', 'site'],
      ['server/chunks/page.js.map', 'site'],
      ['server/chunks/no-map.js', 'site'],
    ])
  })
})
