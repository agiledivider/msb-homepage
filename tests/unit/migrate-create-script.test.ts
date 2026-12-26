/** S6.3: `pnpm migrate:create` makes Payload's template pass our typecheck. */
import { describe, expect, it } from 'vitest'
import { withTypeImports } from '../../scripts/migrate-create'

const aMigration = (importLine: string) => `${importLine}

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.run(sql\`CREATE TABLE \\\`MigrateUpArgs\\\` (id integer);\`)
}
`

describe('a new migration', () => {
  const ready = aMigration("import { type MigrateUpArgs, type MigrateDownArgs, sql } from '@payloadcms/db-sqlite'")

  it('gets its types marked as types, and nothing else changes', () => {
    const fromPayload = aMigration("import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-sqlite'")
    expect(withTypeImports(fromPayload)).toBe(ready)
  })

  it('stays as it is when that was done before', () => {
    expect(withTypeImports(ready)).toBe(ready)
  })
})
