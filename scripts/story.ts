/**
 * story — show one story of docs/BACKLOG.md, or tick it off.
 *
 *   pnpm story S5.46
 *   pnpm story S5.46 --done    # only after Falk's "done" for this story
 *
 * --done sets ✅ and today's date and refreshes docs/BACKLOG-SUMMARY.md. Decisions
 * and implementation notes are still written by hand.
 */
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'

const DONE = '✅'

export type Story = { line: number; text: string }

/** A story runs from its "### <status> <ID> — …" heading to the next heading of the same level or above. */
export function findStory(backlog: string, id: string): Story {
  const lines = backlog.split('\n')
  const start = lines.findIndex((l) => l.startsWith('### ') && l.split(' ')[2]?.toLowerCase() === id.toLowerCase())
  if (start < 0) throw new Error(`no story ${id} in the backlog`)
  const length = lines.slice(start + 1).findIndex((l) => /^#{1,3} /.test(l))
  const end = length < 0 ? lines.length : start + 1 + length
  return { line: start + 1, text: lines.slice(start, end).join('\n').trimEnd() }
}

/** The backlog with this story ticked off; `day` is like 2026-12-26. */
export function markDone(backlog: string, id: string, day: string): string {
  const { line, text } = findStory(backlog, id)
  const [heading, next] = text.split('\n')
  if (!heading) throw new Error(`${id} has no heading`)
  const [, status, ...title] = heading.split(' ')
  if (status === DONE) throw new Error(`${id} is already done`)
  // A partly done story has a status line that tells its history: a person has to rewrite that.
  if (next?.startsWith('**Status:**')) throw new Error(`${id} already has a status line: edit it by hand`)
  const lines = backlog.split('\n')
  lines.splice(line - 1, 1, `### ${DONE} ${title.join(' ')} — ${day}`, `**Status:** ${DONE} done ${day} (Falk).`)
  return lines.join('\n')
}

const berlinDay = (now: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(now)

function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { done: { type: 'boolean' } } })
  const [id] = positionals
  if (!id || positionals.length > 1) throw new Error('usage: pnpm story <ID> [--done]')
  process.chdir(path.resolve(import.meta.dirname, '..'))
  const file = 'docs/BACKLOG.md'
  let backlog = readFileSync(file, 'utf8')
  if (values.done) {
    backlog = markDone(backlog, id, berlinDay(new Date()))
    writeFileSync(file, backlog)
    execFileSync('scripts/backlog-summary.sh', { stdio: 'inherit' })
  }
  const { line, text } = findStory(backlog, id)
  console.log(`${file}:${line}\n\n${text}`)
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    main()
  } catch (err) {
    console.error(err instanceof Error ? err.message : err)
    process.exit(1)
  }
}
