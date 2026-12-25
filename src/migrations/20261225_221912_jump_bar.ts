import { createHash } from 'node:crypto'
import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-sqlite'

/**
 * S3.6: the "Sprungleiste" block. /verein gets it once, directly below the page
 * intro (without an intro: at the top): the live page and its newest version, so
 * that an open draft keeps it, and everything else in it, when it is published.
 * After that it is a normal block; an editor who removes or moves it is not overruled.
 *
 * Timeline titles are now stored as normal text and drawn in capitals, because
 * the Sprungleiste shows them too.
 *
 * Everything runs in one transaction, which Payload doesn't open by itself on
 * SQLite: if the server dies on the way, the database stays as it was and the
 * next start begins again. Plain SQL only (D-010).
 */

type Db = Pick<MigrateUpArgs['db'], 'all' | 'run'>

/** Live rows have text ids; version rows have a number and keep the block's id in `_uuid`. */
const LIVE = { page: 'pages', root: 'layout', key: 'id', idColumns: sql`\`id\` text PRIMARY KEY NOT NULL` }
const HISTORY = {
  page: '_pages_v',
  root: 'version.layout',
  key: '_uuid',
  idColumns: sql`\`id\` integer PRIMARY KEY NOT NULL, \`_uuid\` text`,
}
type Store = typeof LIVE

const OLD_TITLE = 'DIE KURZE GESCHICHTE'
const NEW_TITLE = 'Die kurze Geschichte'

const name = (table: string) => sql.identifier(table)
const blockTable = (store: Store, block: string) => `${store.page}_blocks_${block}`

async function createTable(db: Db, store: Store) {
  const table = blockTable(store, 'jump_bar')
  await db.run(sql`
    CREATE TABLE ${name(table)} (
      \`_order\` integer NOT NULL,
      \`_parent_id\` integer NOT NULL,
      \`_path\` text NOT NULL,
      ${store.idColumns},
      \`block_name\` text,
      FOREIGN KEY (\`_parent_id\`) REFERENCES ${name(store.page)}(\`id\`) ON UPDATE no action ON DELETE cascade
    )`)
  for (const column of ['order', 'parent_id', 'path'])
    await db.run(sql`CREATE INDEX ${name(`${table}_${column}_idx`)} ON ${name(table)} (${name(`_${column}`)})`)
}

/** Gives timeline titles another default, and that text to every title that still has the old default. */
async function changeTimelineTitle(db: Db, store: Store, from: string, to: string) {
  const table = name(blockTable(store, 'timeline'))
  // A new column instead of a new table: dropping the old table would delete the entries that belong to it.
  await db.run(sql`ALTER TABLE ${table} ADD COLUMN \`new_title\` text DEFAULT ${sql.raw(`'${to}'`)}`)
  await db.run(sql`UPDATE ${table} SET \`new_title\` = CASE \`title\` WHEN ${from} THEN ${to} ELSE \`title\` END`)
  await db.run(sql`ALTER TABLE ${table} DROP COLUMN \`title\``)
  await db.run(sql`ALTER TABLE ${table} RENAME COLUMN \`new_title\` TO \`title\``)
}

/**
 * Moves the blocks of a page from position `order` (counted from 1) on by one,
 * with what sits inside them: `layout.3.left` → `layout.4.left` (counted from 0).
 */
async function moveBlocks(db: Db, store: Store, page: number, order: number, by: 1 | -1) {
  const tables = await db.all<{ name: string }>(sql`
    select m.name from sqlite_master m join pragma_table_info(m.name) c on c.name = '_path'
    where m.type = 'table' and m.name glob ${`${store.page}_blocks_*`}`)
  const inside = `${store.root}.`
  const rest = sql`substr(_path, ${inside.length + 1})` // "3.left"
  const index = sql`cast(${rest} as integer)`
  // The cast below keeps "4" from becoming "4.0": numbers from here arrive in SQLite as floats.
  for (const { name: table } of tables) {
    await db.run(sql`
      update ${name(table)} set _order = _order + ${by}
      where _parent_id = ${page} and _path = ${store.root} and _order >= ${order}`)
    await db.run(sql`
      update ${name(table)} set _path = ${inside} || cast(${index} + ${by} as integer) || substr(${rest}, instr(${rest}, '.'))
      where _parent_id = ${page} and substr(_path, 1, ${inside.length}) = ${inside} and ${index} >= ${order - 1}`)
  }
}

async function addBar(db: Db, store: Store, page: number, key: string) {
  const [intro] = await db.all<{ _order: number }>(sql`
    select _order from ${name(blockTable(store, 'page_intro'))}
    where _parent_id = ${page} and _path = ${store.root} order by _order limit 1`)
  const order = (intro?._order ?? 0) + 1
  await moveBlocks(db, store, page, order, 1)
  await db.run(sql`
    insert into ${name(blockTable(store, 'jump_bar'))} (_order, _parent_id, _path, ${name(store.key)})
    values (${order}, ${page}, ${store.root}, ${key})`)
}

export async function up({ db, payload }: MigrateUpArgs): Promise<void> {
  await db.transaction(async (tx) => {
    // Payload notes a finished migration in a second step. If only that failed, this one runs
    // again: the table then shows that /verein had its bar, and it may be gone on purpose.
    const [done] = await tx.all(sql`select 1 from sqlite_master where name = ${blockTable(LIVE, 'jump_bar')}`)
    if (done) return

    for (const store of [LIVE, HISTORY]) {
      await createTable(tx, store)
      await changeTimelineTitle(tx, store, OLD_TITLE, NEW_TITLE)
    }

    const [verein] = await tx.all<{ id: number }>(sql`select id from pages where slug = 'verein'`)
    if (!verein) return
    // The same id live and in the version, so the CMS sees one block and not two.
    const key = createHash('sha256').update(`jump-bar:${verein.id}`).digest('hex').slice(0, 24)
    await addBar(tx, LIVE, verein.id, key)
    const newest = await tx.all<{ id: number }>(sql`
      select id from _pages_v where parent_id = ${verein.id} and latest = 1`)
    for (const version of newest) await addBar(tx, HISTORY, version.id, key)
    payload.logger.info('Sprungleiste: added to /verein')
  })
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.transaction(async (tx) => {
    for (const store of [LIVE, HISTORY]) {
      const table = name(blockTable(store, 'jump_bar'))
      const bars = await tx.all<{ page: number; _order: number }>(sql`
        select _parent_id as page, _order from ${table} order by _order desc`)
      await tx.run(sql`DROP TABLE ${table}`)
      for (const bar of bars) await moveBlocks(tx, store, bar.page, bar._order + 1, -1)
      await changeTimelineTitle(tx, store, NEW_TITLE, OLD_TITLE)
    }
  })
}
