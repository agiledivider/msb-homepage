/**
 * For tests of migrations that change page blocks: writes page layouts straight
 * into the tables, the way Payload stores them, and reads them back.
 */
import { DatabaseSync } from 'node:sqlite'
import { drizzle } from '@payloadcms/db-sqlite/drizzle/libsql'
import type { migrations } from '@/migrations'

export type Migration = (typeof migrations)[number]
type Args = Parameters<Migration['up']>[0]
export const open = (file: string) => drizzle({ connection: { url: `file:${file}` } })
export const migrate = (m: Migration, db: unknown) =>
  m.up({ db, payload: { logger: { info() {} } } } as unknown as Args)

/** Runs a migration with a database that fails at statement `failAt` (0: never); returns how many ran. */
export async function migrateUntil(migration: Migration, file: string, failAt: number) {
  const db = open(file)
  let n = 0
  const failing = (tx: object) =>
    new Proxy(tx, {
      get(target, prop) {
        const value = Reflect.get(target, prop)
        if (prop !== 'run' && prop !== 'all') return value
        return (...args: unknown[]) => {
          n += 1
          if (n === failAt) throw new Error('interrupted')
          return value.apply(target, args)
        }
      },
    })
  const transaction = (work: (tx: object) => Promise<void>) => db.transaction((tx) => work(failing(tx)))
  try {
    await migrate(migration, { transaction })
  } finally {
    db.$client.close()
  }
  return n
}

type Row = Record<string, string | null>
/** A block as a test writes it; `left` and `right` only in Zwei Spalten. */
export type Block = { type: string; name?: string; left?: Block[]; right?: Block[] } & Record<string, unknown>
const snake = (s: string) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)

let count = 0
const insert = (db: DatabaseSync, table: string, row: Record<string, string | number | null>) =>
  db
    .prepare(
      `insert into "${table}" (${Object.keys(row).map((k) => `"${k}"`)}) values (${Object.keys(row).map(() => '?')})`,
    )
    .run(...Object.values(row)).lastInsertRowid as number

function putBlocks(db: DatabaseSync, store: 'pages' | '_pages_v', parent: number, at: string, blocks: Block[]) {
  const key = () => {
    count += 1
    return count.toString(16).padStart(24, '0')
  }
  blocks.forEach(({ type, name, left, right, ...fields }, i) => {
    const table = `${store}_blocks_${snake(type)}`
    const id = key()
    const scalars = Object.entries(fields).filter(([, v]) => !Array.isArray(v))
    const rowid = insert(db, table, {
      _order: i + 1,
      _parent_id: parent,
      _path: at,
      [store === 'pages' ? 'id' : '_uuid']: id,
      block_name: name ?? null,
      ...Object.fromEntries(
        scalars.map(([k, v]) => [snake(k), v && typeof v === 'object' ? JSON.stringify(v) : (v as string | null)]),
      ),
    })
    for (const [field, rows] of Object.entries(fields).filter(([, v]) => Array.isArray(v))) {
      ;(rows as Row[]).forEach((row, j) => {
        insert(db, `${table}_${snake(field)}`, {
          _order: j + 1,
          _parent_id: store === 'pages' ? id : rowid,
          [store === 'pages' ? 'id' : '_uuid']: key(),
          ...row,
        })
      })
    }
    putBlocks(db, store, parent, `${at}.${i}.left`, left ?? [])
    putBlocks(db, store, parent, `${at}.${i}.right`, right ?? [])
  })
}

export function putPage(db: DatabaseSync, id: number, slug: string, layout: Block[]) {
  insert(db, 'pages', { id, title: `Seite ${slug}`, slug, _status: 'published', review_status: 'approved' })
  putBlocks(db, 'pages', id, 'layout', layout)
}

export function putVersion(db: DatabaseSync, id: number, page: number, slug: string, layout: Block[], latest: boolean) {
  insert(db, '_pages_v', {
    id,
    parent_id: page,
    version_title: `Seite ${slug}`,
    version_slug: slug,
    version__status: latest ? 'draft' : 'published',
    latest: latest ? 1 : 0,
  })
  putBlocks(db, '_pages_v', id, 'version.layout', layout)
}

/** What Payload returns, reduced to the notation above. */
export function simplify(blocks: Record<string, unknown>[] | null | undefined): Block[] {
  return (blocks ?? []).map(({ blockType, blockName, id: _id, left, right, ...fields }) => {
    const clean = Object.fromEntries(
      Object.entries(fields).map(([k, v]) => [
        k,
        Array.isArray(v) ? v.map(({ id: _rowId, ...row }: Record<string, unknown>) => row) : v,
      ]),
    )
    const sides = {
      ...((left as [])?.length ? { left: simplify(left as []) } : {}),
      ...((right as [])?.length ? { right: simplify(right as []) } : {}),
    }
    return { type: blockType as string, ...(blockName ? { name: blockName as string } : {}), ...clean, ...sides }
  })
}

/** Every row of every table. */
export function dump(file: string) {
  const db = new DatabaseSync(file, { readOnly: true })
  const tables = db
    .prepare(`select name from sqlite_master where type = 'table' and name not like 'sqlite_%' order by name`)
    .all()
    .map((r) => String(r.name))
  const all = Object.fromEntries(tables.map((n) => [n, db.prepare(`select * from "${n}"`).all()]))
  db.close()
  return all
}
