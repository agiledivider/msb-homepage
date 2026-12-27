#!/usr/bin/env node
/**
 * trim-modules.mjs — leave out of node_modules what an image never uses (S6.13).
 *
 *   node trim-modules.mjs build <node_modules>     # for images that run `next build`
 *   node trim-modules.mjs runtime <node_modules>   # for the app, which only serves
 *   node trim-modules.mjs check <.next>            # fails if the server needs something `runtime` removes
 *
 * For the image builds only. Every rule says why its files are never used, and
 * an update that breaks one stops CI, not the server: the app image runs its own
 * `next build` on the `build` set (so the publisher's is proven too), and `check`
 * compares the `runtime` set with Next's list of the files each route loads.
 */
import { readdirSync, readFileSync, unlinkSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

/** `matches` gets the path inside node_modules: `next/dist/docs/index.md`. */
const RULES = [
  // Only debuggers and stack traces look at them, and both do without. The maps
  // of our own server code are in .next and stay.
  { name: 'source maps', sets: ['build', 'runtime'], matches: (f) => /\.(js|mjs|cjs|css|d\.[cm]?ts)\.map$/.test(f) },
  // The manual for coding agents; only `next dev` and `next upgrade` point to it.
  { name: 'Next docs', sets: ['build', 'runtime'], matches: (f) => f.startsWith('next/dist/docs/') },
  // Payload imports only its types: the editor itself would come from a CDN. An
  // import of the code would stop `next build`.
  {
    name: 'Monaco code',
    sets: ['build', 'runtime'],
    matches: (f) => f.startsWith('monaco-editor/') && !/\.d\.ts$|\/package\.json$/.test(f),
  },
  // Linter and test runner. The tests are not in the build context, so the type
  // check never meets them.
  {
    name: 'lint and test tools',
    sets: ['build'],
    matches: (f) => /^(@biomejs|vitest|@vitest|vite|rolldown|@rolldown)\//.test(f),
  },
  // Types exist for the type check in `next build`, no program loads them.
  { name: 'type declarations', sets: ['runtime'], matches: (f) => /\.d\.[cm]?ts$/.test(f), notCode: true },
  // Next's compiler: `next start` doesn't compile (S6.8).
  { name: 'Next compiler', sets: ['runtime'], matches: (f) => f.startsWith('@next/swc-') },
  // The program behind `tsc`. The MCP plugin calls TypeScript 6, a package of its own.
  { name: 'TypeScript 7 compiler', sets: ['runtime'], matches: (f) => f.startsWith('@typescript/typescript-') },
  // Next's replacement for sharp, off unless `experimental.imgOptSafeMode` is set.
  {
    name: "Next's second image converter",
    sets: ['runtime'],
    matches: (f) => f.startsWith('@next/safe-image-optimization-'),
  },
]

/** The rule of this set that removes the file, if any. */
export function ruleFor(set, file) {
  const inside = file.split(path.sep).join('/').split('node_modules/').at(-1)
  return RULES.find((rule) => rule.sets.includes(set) && rule.matches(inside))
}

/** Every file below a folder. Not `readdir`'s `recursive`: that follows pnpm's links. */
export const filesIn = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name)
    if (entry.isDirectory()) return filesIn(file)
    return entry.isFile() ? [file] : []
  })

function trim(set, modules) {
  const removed = new Map()
  for (const file of filesIn(modules)) {
    const rule = ruleFor(set, file)
    if (!rule) continue
    unlinkSync(file)
    removed.set(rule.name, (removed.get(rule.name) ?? 0) + 1)
  }
  for (const [name, count] of removed) console.log(`removed ${name}: ${count} files`)
}

/** Files a route or the server loads (Next's *.nft.json) that `runtime` would remove. */
export function neededButRemoved(nextDir) {
  const needed = filesIn(nextDir)
    .filter((file) => file.endsWith('.nft.json'))
    .flatMap((trace) =>
      JSON.parse(readFileSync(trace, 'utf8')).files.map((file) => path.resolve(path.dirname(trace), file)),
    )
    .filter((file) => file.includes(`${path.sep}node_modules${path.sep}`))
  if (!needed.length) throw new Error(`${nextDir} names no needed packages (did Next change its *.nft.json files?)`)
  return [...new Set(needed)].filter((file) => {
    const rule = ruleFor('runtime', file)
    return rule && !rule.notCode
  })
}

function main([command, dir]) {
  if (!dir || !['build', 'runtime', 'check'].includes(command))
    throw new Error('usage: trim-modules.mjs build|runtime <node_modules> | check <.next>')
  if (command !== 'check') return trim(command, dir)
  const missing = neededButRemoved(dir)
  if (missing.length)
    throw new Error(`the server needs files that trim-modules.mjs removes:\n  ${missing.join('\n  ')}`)
  console.log('no file the server needs is removed')
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main(process.argv.slice(2))
