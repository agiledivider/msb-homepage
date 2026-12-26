import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { evidence, type Result, runLane, type Step, stepLine, summary, takeLock, writeJson } from '../../scripts/gate'
import { elementAt } from '../helpers/elementAt'

const aTempDir = () => mkdtempSync(path.join(tmpdir(), 'msb-gate-test-'))
const aStep = (name: string, js: string): Step => ({ name, command: [process.execPath, '-e', js] })
const aResult = (over: Partial<Result> = {}): Result => ({
  name: 'lint',
  ok: true,
  seconds: 1.23,
  log: '/logs/lint.log',
  ...over,
})
const noLog = () => ''

describe('runLane', () => {
  it('runs every step, also after a failed one, and keeps the output of both streams', async () => {
    const seen: string[] = []
    const results = await runLane(
      [
        aStep('bad', 'console.log("out"); console.error("err"); process.exit(3)'),
        { name: 'missing', command: ['no-such-command-here'] },
        aStep('good', ''),
      ],
      aTempDir(),
      (r) => seen.push(r.name),
    )
    expect(results.map((r) => r.ok)).toEqual([false, false, true])
    expect(seen).toEqual(['bad', 'missing', 'good'])
    expect(readFileSync(elementAt(results, 0).log, 'utf8')).toBe('out\nerr\n')
    expect(readFileSync(elementAt(results, 1).log, 'utf8')).toContain('could not start')
  })
})

describe('summary', () => {
  it('shows the tests line and exits 0 when all is well', () => {
    const { lines, exitCode } = summary([aResult(), aResult({ name: 'test' })], 47.12, (r) =>
      r.name === 'test' ? ' Test Files  2 passed (2)\n      Tests  1204 passed | 1 skipped (1205)\n' : '',
    )
    expect(exitCode).toBe(0)
    expect(lines).toEqual(['Tests 1204 passed | 1 skipped (1205)', 'total 47.1 s', 'gate ok'])
  })

  it('shows the end of a failed log without colour codes, says where it is and exits 1', () => {
    const log = Array.from({ length: 100 }, (_, i) => `\u001b[31mline ${i}\u001b[39m`).join('\n')
    const { lines, exitCode } = summary([aResult({ ok: false }), aResult({ name: 'build' })], 10, () => log)
    expect(exitCode).toBe(1)
    expect(lines).toContain('--- lint: end of /logs/lint.log')
    expect(lines).toContain('line 99')
    expect(lines).not.toContain('line 0')
    expect(lines.at(-1)).toBe('gate FAILED: lint')
  })

  it('says so when it took longer than the budget, without failing', () => {
    const { lines, exitCode } = summary([aResult()], 301, noLog)
    expect(lines.filter((l) => l.startsWith('OVER BUDGET'))).toHaveLength(1)
    expect(exitCode).toBe(0)
    expect(summary([aResult()], 299, noLog).lines.join()).not.toContain('OVER BUDGET')
  })

  it('has one line per step', () => {
    expect(stepLine(aResult())).toBe('ok     lint      1.2 s')
    expect(stepLine(aResult({ ok: false }))).toBe('FAILED lint      1.2 s')
  })
})

describe('evidence', () => {
  const aRun = {
    commit: 'abc123',
    uncommittedChanges: true,
    startedAt: new Date('2026-12-26T10:00:00Z'),
    seconds: 47.123,
  }

  it('says what was checked, when and with which result', () => {
    const results = [aResult(), aResult({ name: 'test', log: '/logs/test.log' })]
    const log = '      Tests  1204 passed | 1 skipped (1205)\n'
    expect(evidence(results, aRun, (r) => (r.name === 'test' ? log : ''))).toEqual({
      ok: true,
      commit: 'abc123',
      uncommittedChanges: true,
      startedAt: '2026-12-26T10:00:00.000Z',
      seconds: 47.1,
      steps: [
        { name: 'lint', ok: true, seconds: 1.2, log: '/logs/lint.log' },
        { name: 'test', ok: true, seconds: 1.2, log: '/logs/test.log' },
      ],
      tests: 'Tests 1204 passed | 1 skipped (1205)',
    })
  })

  it('is not ok when a step failed, and says so when no tests ran', () => {
    const { ok, steps, tests } = evidence([aResult(), aResult({ name: 'test', ok: false })], aRun, noLog)
    expect(ok).toBe(false)
    expect(steps.map((s) => s.ok)).toEqual([true, false])
    expect(tests).toBeNull()
  })
})

describe('writeJson', () => {
  it('creates the folder, replaces an older file and leaves no temp file behind', () => {
    const file = path.join(aTempDir(), 'new-folder', 'summary.json')
    writeJson(file, { ok: true })
    writeJson(file, { ok: false })
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ ok: false })
    expect(readdirSync(path.dirname(file))).toEqual(['summary.json'])
  })
})

describe('takeLock', () => {
  it('lets one gate in at a time', () => {
    const file = path.join(aTempDir(), 'new-folder', 'gate.lock')
    const first = takeLock(file)
    expect(first).toBeDefined()
    expect(takeLock(file)).toBeUndefined()
    first?.release()
    const next = takeLock(file)
    expect(next).toBeDefined()
    next?.release()
  })

  it('is free again when the process that held it was killed', async () => {
    const file = path.join(aTempDir(), 'gate.lock')
    const holder = spawn(process.execPath, [
      '-e',
      `const db = new (require('node:sqlite').DatabaseSync)(process.argv[1]);
       db.exec('BEGIN EXCLUSIVE'); console.log('locked'); setInterval(() => db, 1000)`,
      file,
    ])
    await once(holder.stdout, 'data')
    expect(takeLock(file)).toBeUndefined()
    holder.kill('SIGKILL')
    await once(holder, 'exit')
    const lock = takeLock(file)
    expect(lock).toBeDefined()
    lock?.release()
  })
})
