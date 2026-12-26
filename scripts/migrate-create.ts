/**
 * migrate-create — a new migration for a changed schema, ready for our typecheck.
 *
 *   pnpm migrate:create <name>
 *
 * Runs `payload migrate:create` and marks the types in its import line as types.
 * Payload's template is fixed and leaves that out, which `verbatimModuleSyntax`
 * in tsconfig.json refuses (S6.3).
 */
import { spawnSync } from 'node:child_process'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const MIGRATIONS = path.resolve(import.meta.dirname, '../src/migrations')

/** The migration with `type` in front of the types it imports; unchanged when it is there already. */
export const withTypeImports = (migration: string) =>
  migration.replace(/^import \{[^}]*\} from '@payloadcms\/db-sqlite'/m, (line) =>
    line.replace(/(?<!type )\bMigrate(?:Up|Down)Args\b/g, 'type $&'),
  )

function main() {
  const { status, error } = spawnSync('pnpm', ['payload', 'migrate:create', ...process.argv.slice(2)], {
    stdio: 'inherit', // it asks when a column may have been renamed
  })
  if (error) throw error
  if (status !== 0) process.exit(status ?? 1)

  for (const name of readdirSync(MIGRATIONS).filter((f) => f.endsWith('.ts'))) {
    const file = path.join(MIGRATIONS, name)
    const source = readFileSync(file, 'utf8')
    const fixed = withTypeImports(source)
    if (fixed !== source) writeFileSync(file, fixed)
  }
}

if (import.meta.url === `file://${process.argv[1]}`) main()
