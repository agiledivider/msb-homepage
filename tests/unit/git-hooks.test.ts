/** The local checks before a commit (S6.4), run by a real git in a throwaway repository. */
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'

const ROOT = path.resolve(import.meta.dirname, '../..')
const HOOKS = path.join(ROOT, 'scripts/git-hooks')
const repos: string[] = []
let repo = ''

const env = {
  ...process.env,
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.org',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.org',
}
// Set by git while it runs a hook; they would point these commands at our own repository.
for (const name of Object.keys(env))
  if (/^GIT_(DIR|WORK_TREE|INDEX_FILE|PREFIX)$/.test(name)) Reflect.deleteProperty(env, name)

function git(...args: string[]) {
  const { status, stdout, stderr } = spawnSync('git', args, { cwd: repo, env, encoding: 'utf8' })
  return { ok: status === 0, output: stdout + stderr }
}
const write = (name: string, text: string) => writeFileSync(path.join(repo, name), text)
const commit = (...message: string[]) => git('commit', '--allow-empty', ...message.flatMap((m) => ['-m', m]))

beforeEach(() => {
  repo = mkdtempSync(path.join(tmpdir(), 'msb-hooks-'))
  repos.push(repo)
  git('init', '-q')
  mkdirSync(path.join(repo, 'scripts'))
  cpSync(HOOKS, path.join(repo, 'scripts/git-hooks'), { recursive: true })
  cpSync(path.join(ROOT, 'biome.jsonc'), path.join(repo, 'biome.jsonc'))
  symlinkSync(path.join(ROOT, 'node_modules'), path.join(repo, 'node_modules'))
  write('.gitignore', 'node_modules\n')
  git('config', 'core.hooksPath', 'scripts/git-hooks')
})
afterAll(() => {
  for (const dir of repos) rmSync(dir, { recursive: true, force: true })
})

describe('the message', () => {
  it.each(['feat(events): show the next date (S5.1)', 'fix: keep drafts private', 'refactor!: drop the old API'])(
    'accepts "%s"',
    (subject) => {
      expect(commit(subject)).toMatchObject({ ok: true })
    },
  )

  it.each([
    ['no type', 'Show the next date'],
    ['an unknown type', 'feature: show the next date'],
    ['more than 72 characters', `feat: ${'x'.repeat(67)}`],
  ])('refuses %s', (_, subject) => {
    const { ok, output } = commit(subject)
    expect(ok).toBe(false)
    expect(output).toContain('commit-msg:')
  })

  it.each(['Co-Authored-By: Claude <noreply@anthropic.com>', 'Generated with [Claude Code](https://claude.com)'])(
    'refuses "%s"',
    (line) => {
      const { ok, output } = commit('feat: show the next date', line)
      expect(ok).toBe(false)
      expect(output).toContain('AI attribution')
    },
  )

  it('accepts a person as co-author', () => {
    expect(commit('feat: show the next date', 'Co-Authored-By: Kim <kim@example.org>')).toMatchObject({ ok: true })
  })
})

describe('the files', () => {
  it('refuses a staged file with a lint problem, and names it', () => {
    write('bad.ts', 'export const  a = 1;;\n')
    git('add', 'bad.ts')
    const { ok, output } = commit('feat: add a')
    expect(ok).toBe(false)
    expect(output).toContain('bad.ts')
  })

  it('looks only at what is staged', () => {
    write('bad.ts', 'export const  a = 1;;\n')
    write('good.ts', 'export const a = 1\n')
    git('add', 'good.ts')
    expect(commit('feat: add a')).toMatchObject({ ok: true })
  })

  it('has nothing to say about files Biome does not know', () => {
    write('notes.md', '# Notes\n')
    git('add', 'notes.md')
    expect(commit('docs: add notes')).toMatchObject({ ok: true })
  })

  it('refuses a package.json whose lockfile change was left behind', () => {
    write('package.json', '{ "name": "x" }\n')
    write('pnpm-lock.yaml', "lockfileVersion: '9.0'\n")
    git('add', '.')
    git('-c', 'core.hooksPath=/dev/null', 'commit', '-q', '-m', 'chore: start')
    write('package.json', '{ "name": "y" }\n')
    write('pnpm-lock.yaml', "lockfileVersion: '9.0'\n# changed\n")
    git('add', 'package.json')
    const { ok, output } = commit('chore: rename')
    expect(ok).toBe(false)
    expect(output).toContain('pnpm-lock.yaml')
  })
})

it("keeps Git LFS's own hooks, which upload pictures and videos on a push", () => {
  for (const hook of ['post-checkout', 'post-commit', 'post-merge', 'pre-push'])
    expect(readFileSync(path.join(HOOKS, hook), 'utf8')).toContain(`git lfs ${hook} "$@"`)
  expect(readdirSync(HOOKS)).toHaveLength(6)
})
