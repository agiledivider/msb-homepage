import {
  appendFileSync,
  closeSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import { Entry } from './entry'
import { noPushes, PushState } from './pushPolicy'

/**
 * The files behind the errors page (S6.12): one per day with a line of JSON per
 * error, plus state.json with the counts and the push messages. Files and not
 * the CMS database: the database can be what's broken, and its backups are kept
 * for longer than errors may be. Days are UTC, so no day has 23 or 25 hours.
 */

const DAY_MS = 24 * 60 * 60_000
export const KEEP_DAYS = 14
const DAY_FILE = /^(\d{4}-\d{2}-\d{2})\.jsonl$/

export const dayOf = (ms: number): string => new Date(ms).toISOString().slice(0, 10)

/** Errors before this are neither shown nor kept. */
export const cutoff = (now: number): number => now - KEEP_DAYS * DAY_MS

/** Has even the last moment of the day become too old? */
export const isOver = (day: string, now: number): boolean => Date.parse(`${day}T00:00:00Z`) + DAY_MS <= cutoff(now)

const DayCounts = z.object({
  /** Repeats that were only counted, per error. */
  more: z.record(z.string(), z.object({ count: z.number(), last: z.number() })),
  /** Errors beyond the daily limit, of which nothing else is known. */
  omitted: z.number(),
})
export type DayCounts = z.infer<typeof DayCounts>

const State = z.object({ push: PushState, days: z.record(z.string(), DayCounts) })
export type State = z.infer<typeof State>

/** A line cut off by a crash or a full disk is skipped, the rest still counts. */
function parseLine(line: string): Entry[] {
  try {
    const entry = Entry.safeParse(JSON.parse(line))
    return entry.success ? [entry.data] : []
  } catch {
    return []
  }
}

const isMissing = (err: unknown) => (err as { code?: unknown } | null)?.code === 'ENOENT'

const readIfThere = (file: string): string => {
  try {
    return readFileSync(file, 'utf8')
  } catch (err) {
    if (isMissing(err)) return ''
    throw err
  }
}

export class ErrorFiles {
  constructor(private readonly dir: string) {}

  private file = (name: string) => path.join(this.dir, name)

  days(): string[] {
    try {
      return readdirSync(this.dir).flatMap((name) => DAY_FILE.exec(name)?.[1] ?? [])
    } catch (err) {
      if (isMissing(err)) return []
      throw err
    }
  }

  read(day: string): Entry[] {
    return readIfThere(this.file(`${day}.jsonl`))
      .split('\n')
      .filter(Boolean)
      .flatMap(parseLine)
  }

  /** Returns how many bytes were added. */
  append(day: string, entry: Entry): number {
    mkdirSync(this.dir, { recursive: true, mode: 0o700 })
    const line = `${JSON.stringify(entry)}\n`
    appendFileSync(this.file(`${day}.jsonl`), line, { mode: 0o600 })
    return Buffer.byteLength(line)
  }

  readState(): State {
    try {
      const state = State.safeParse(JSON.parse(readIfThere(this.file('state.json'))))
      if (state.success) return state.data
    } catch {
      // none yet, or damaged: start anew, the errors themselves are in the day files
    }
    return { push: noPushes(), days: {} }
  }

  writeState(state: State): void {
    mkdirSync(this.dir, { recursive: true, mode: 0o700 })
    const temp = this.file('state.json.tmp')
    const fd = openSync(temp, 'w', 0o600)
    try {
      writeFileSync(fd, JSON.stringify(state))
      fsyncSync(fd)
    } finally {
      closeSync(fd)
    }
    renameSync(temp, this.file('state.json'))
  }

  /** Deletes the days that are over. */
  prune(now: number): void {
    for (const day of this.days()) if (isOver(day, now)) rmSync(this.file(`${day}.jsonl`), { force: true })
  }
}
