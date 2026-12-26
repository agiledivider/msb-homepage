/**
 * gate — the full gate in one command: types, lint, typecheck, build, tests.
 *
 *   pnpm gate
 *
 * Every step always runs, so one run shows everything that is broken. Exit 1
 * when any step failed. Output is plain text; the full logs go to a temp folder.
 *
 * Safe next to the dev server: `next build` writes to .next, `next dev` to
 * .next/dev, and every test file has its own temp database (tests/setup.ts).
 */
import { spawn } from 'node:child_process'
import { closeSync, mkdirSync, mkdtempSync, openSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as sleep } from 'node:timers/promises'
import { stripVTControlCharacters } from 'node:util'

const BUDGET_S = 5 * 60
const TAIL_LINES = 40
const KILL_AFTER_MS = 5_000

export type Step = { name: string; command: string[] }
export type Result = { name: string; ok: boolean; seconds: number; log: string }

const pnpm = (name: string, script = name): Step => ({ name, command: ['pnpm', script] })

/** Lint, typecheck and build read the generated types. */
const FIRST = pnpm('types', 'generate:types')
/**
 * Two lanes side by side. Typecheck and build stay in one lane because the
 * build rewrites .next/types while typecheck would read it.
 */
const LANES = [[pnpm('lint'), pnpm('typecheck'), pnpm('build')], [pnpm('test')]]

/** Process groups of the running steps, so an abort reaches exactly these and their children. */
const running = new Set<number>()
let stopping = false

export async function runStep(step: Step, logDir: string): Promise<Result> {
  const log = path.join(logDir, `${step.name}.log`)
  const out = openSync(log, 'w')
  const started = performance.now()
  const { FORCE_COLOR: _, ...env } = process.env
  const ok = await new Promise<boolean>((resolve) => {
    // detached: an own process group, so the step can be stopped with all its workers
    const child = spawn(step.command[0], step.command.slice(1), {
      stdio: ['ignore', out, out],
      env: { ...env, NO_COLOR: '1' },
      detached: true,
    })
    const { pid } = child
    if (pid) running.add(pid)
    child.on('error', (err) => {
      writeFileSync(log, `could not start: ${err.message}\n`)
      resolve(false)
    })
    child.on('exit', (code) => {
      if (pid) running.delete(pid)
      resolve(code === 0)
    })
  })
  closeSync(out)
  return { name: step.name, ok, seconds: (performance.now() - started) / 1000, log }
}

/** Runs the steps of a lane one after another, also when one fails. */
export async function runLane(steps: Step[], logDir: string, onDone: (r: Result) => void): Promise<Result[]> {
  const results: Result[] = []
  for (const step of steps) {
    if (stopping) break
    const result = await runStep(step, logDir)
    onDone(result)
    results.push(result)
  }
  return results
}

export const stepLine = (r: Result) => `${r.ok ? 'ok    ' : 'FAILED'} ${r.name.padEnd(9)} ${r.seconds.toFixed(1)} s`

/** What to print at the end, and the exit code. `logOf` returns the text of a step's log. */
export function summary(results: Result[], totalSeconds: number, logOf: (r: Result) => string) {
  const lines: string[] = []
  const textOf = (r: Result) => stripVTControlCharacters(logOf(r)).trimEnd().split('\n')
  const failed = results.filter((r) => !r.ok)
  for (const r of failed) lines.push('', `--- ${r.name}: end of ${r.log}`, ...textOf(r).slice(-TAIL_LINES))
  if (failed.length) lines.push('')

  const test = results.find((r) => r.name === 'test')
  const testsLine = test && textOf(test).find((line) => /^\s*Tests\s+\d/.test(line))
  if (testsLine) lines.push(testsLine.trim().replace(/\s+/g, ' '))
  lines.push(`total ${totalSeconds.toFixed(1)} s`)
  if (totalSeconds > BUDGET_S) lines.push(`OVER BUDGET: the gate should take at most ${BUDGET_S} s`)
  lines.push(failed.length ? `gate FAILED: ${failed.map((r) => r.name).join(', ')}` : 'gate ok')
  return { lines, exitCode: failed.length ? 1 : 0 }
}

/**
 * Makes sure only one gate runs in this checkout. The lock is an open SQLite
 * transaction, because the system drops it when the process ends, however it
 * ends: no stale lock files, no guessing whether an old process id is alive.
 * Returns undefined when another gate holds it.
 */
export function takeLock(file: string): { release: () => void } | undefined {
  mkdirSync(path.dirname(file), { recursive: true })
  const db = new DatabaseSync(file)
  try {
    db.exec('BEGIN EXCLUSIVE')
  } catch (err) {
    db.close()
    if ((err as { errcode?: number }).errcode === 5) return undefined // SQLITE_BUSY
    throw err
  }
  return { release: () => db.close() }
}

const signalGroup = (pid: number, signal: NodeJS.Signals | 0): boolean => {
  try {
    return process.kill(-pid, signal)
  } catch {
    return false // the group is gone
  }
}

/** Stops the running steps with all their children; whoever ignores it is killed after KILL_AFTER_MS. */
async function stopSteps() {
  const groups = [...running]
  for (const pid of groups) signalGroup(pid, 'SIGTERM')
  const until = Date.now() + KILL_AFTER_MS
  while (groups.some((pid) => signalGroup(pid, 0)) && Date.now() < until) await sleep(100)
  for (const pid of groups) signalGroup(pid, 'SIGKILL')
}

async function main() {
  const root = path.resolve(import.meta.dirname, '..')
  process.chdir(root)
  const lock = takeLock(path.join(root, 'node_modules/.cache/gate.lock'))
  if (!lock) {
    console.error('another `pnpm gate` is running in this checkout; try again when it is done')
    process.exit(1)
  }

  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const)
    process.on(signal, () => {
      if (stopping) return // Ctrl-C arrives twice: from the terminal and passed on by tsx
      stopping = true
      void stopSteps().then(() => {
        console.log('gate stopped')
        process.exit(130)
      })
    })

  const logDir = mkdtempSync(path.join(tmpdir(), 'msb-gate-'))
  console.log(`logs: ${logDir}`)
  const started = performance.now()
  const lane = (steps: Step[]) => runLane(steps, logDir, (r) => stopping || console.log(stepLine(r)))
  const results = [...(await lane([FIRST])), ...(await Promise.all(LANES.map(lane))).flat()]
  if (stopping) return // stopSteps ends the process
  const { lines, exitCode } = summary(results, (performance.now() - started) / 1000, (r) => readFileSync(r.log, 'utf8'))
  console.log(lines.join('\n'))
  process.exitCode = exitCode
  lock.release() // at the very end: a lock nobody refers to any more may be cleaned up early
}

if (import.meta.url === `file://${process.argv[1]}`) await main()
