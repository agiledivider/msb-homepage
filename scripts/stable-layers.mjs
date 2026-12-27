#!/usr/bin/env node
/**
 * stable-layers.mjs — give the same files the same image layer, in every build (S6.13).
 *
 *   node stable-layers.mjs <dir>...                   # file times that depend only on the content
 *   node stable-layers.mjs --split <.next> <target>   # moves .next to <target>/next-{packages,cms,site}/app/.next
 *
 * For the image builds only. A layer's identity covers its file times, and a
 * fresh checkout or install gives every file a new one: the registry and the
 * server would then get everything again although nothing changed.
 *
 * A file's time comes from its content, not from one fixed date: browsers ask
 * "still the same?" by size and time, so a changed file needs another time.
 */
import { createHash } from 'node:crypto'
import { existsSync, lutimesSync, mkdirSync, readdirSync, readFileSync, renameSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { filesIn } from './trim-modules.mjs'

const YEAR_2000 = 946_684_800

/** Seconds since 1970, between 2000 and 2017, decided by the content alone. */
export const timeFor = (content) => YEAR_2000 + (createHash('sha256').update(content).digest().readUInt32BE(0) >>> 3)

export function fixTimes(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name)
    if (entry.isDirectory()) fixTimes(file)
    else setTime(file, entry.isFile() ? timeFor(readFileSync(file)) : YEAR_2000)
  }
  setTime(dir, YEAR_2000)
}

// The `l` one changes a link itself, not the file it points to.
const setTime = (file, time) => lutimesSync(file, time, time)

/**
 * Which part of .next a server chunk belongs to, by the source files in its map:
 * `packages` has none of ours, so only an update changes it; `cms` holds the
 * Payload config with all it pulls in, by far the largest chunks; the rest is `site`.
 */
export function partOf(sources) {
  if (sources.some((source) => source.endsWith('/src/payload.config.ts'))) return 'cms'
  const ours = sources.some((source) => !/node_modules|^turbopack:\/\/|\[turbopack\]/.test(source))
  return sources.length === 0 || ours ? 'site' : 'packages'
}

const sourcesIn = (map) => (map.sections ? map.sections.flatMap((s) => s.map.sources ?? []) : (map.sources ?? []))

/** Moves two parts out; whatever isn't recognised stays in `site`, so nothing can get lost. */
export function splitNext(nextDir, target) {
  for (const map of filesIn(path.join(nextDir, 'server/chunks'))) {
    if (!map.endsWith('.js.map')) continue
    const part = partOf(sourcesIn(JSON.parse(readFileSync(map, 'utf8'))))
    if (part === 'site') continue
    for (const file of [map, map.slice(0, -'.map'.length)]) {
      if (existsSync(file)) move(file, path.join(target, `next-${part}`, 'app/.next', path.relative(nextDir, file)))
    }
  }
  move(path.join(nextDir, 'static/media'), path.join(target, 'next-packages/app/.next/static/media')) // the fonts
  move(nextDir, path.join(target, 'next-site/app/.next'))
}

function move(from, to) {
  mkdirSync(path.dirname(to), { recursive: true })
  renameSync(from, to)
}

function main(args) {
  if (args[0] === '--split' && args.length === 3) splitNext(args[1], args[2])
  else if (args.length && !args[0].startsWith('--')) args.forEach(fixTimes)
  else throw new Error('usage: stable-layers.mjs <dir>... | --split <.next> <target>')
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main(process.argv.slice(2))
