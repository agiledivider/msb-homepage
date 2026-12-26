import { createHash } from 'node:crypto'
import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-sqlite'

/**
 * S3.8: drops the retired "Verein Intro" block. Pages that still use it (an old
 * backup, a page nobody converted) become general blocks first, live and in the
 * version history: Zwei Spalten (Text, Zitat | Zeitleiste), then Werte. Empty
 * parts are left out, nothing is added.
 *
 * Everything runs in one transaction, which Payload doesn't open by itself on
 * SQLite: if a page can't be converted or the server dies, the database stays as
 * it was and the next start begins again. Plain SQL only (D-010).
 */

type Db = Pick<MigrateUpArgs['db'], 'all' | 'run'>
type Intro = {
  id: string | number
  key: string
  parent: number
  path: string
  body: string | null
  quote: string | null
  timeline_title: string | null
  block_name: string | null
}
type Block = { tbl: string; id: string | number }

/** Live rows have text ids; version rows have a number and keep the block's id in `_uuid`. */
const LIVE = { page: 'pages', root: 'layout', key: 'id', title: 'title', slug: 'slug' }
const HISTORY = { page: '_pages_v', root: 'version.layout', key: '_uuid', title: 'version_title', slug: 'version_slug' }
type Store = typeof LIVE

const name = (table: string) => sql.identifier(table)
const introTable = (store: Store) => `${store.page}_blocks_verein_intro`

/** Id of a new block, the same for a live page and its versions, so the CMS sees one block and not two. */
const newKey = (intro: Intro, part: string) =>
  createHash('sha256').update(`${intro.key}:${part}`).digest('hex').slice(0, 24)

/** Every table with blocks of a page. */
async function blockTables(db: Db, store: Store): Promise<string[]> {
  const rows = await db.all<{ name: string }>(sql`
    select m.name from sqlite_master m join pragma_table_info(m.name) c on c.name = '_path'
    where m.type = 'table' and m.name glob ${`${store.page}_blocks_*`}`)
  return rows.map((r) => r.name)
}

/** The blocks at the top level of a page, in the order Payload shows them. */
const topLevel = (db: Db, store: Store, tables: string[], page: number) =>
  db.all<Block>(sql`
    ${sql.join(
      tables.map(
        (t) => sql`select ${t} as tbl, id, _order from ${name(t)} where _parent_id = ${page} and _path = ${store.root}`,
      ),
      sql` union all `,
    )} order by _order`)

/** Rows of an array field, as they must arrive in the new table. */
const rows = (db: Db, store: Store, table: string, parent: string | number, fields: [string, string]) =>
  db.all<object>(sql`
    select _order, ${name(store.key)} as key, ${name(fields[0])}, ${name(fields[1])}
    from ${name(table)} where _parent_id = ${parent} order by _order`)

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** Writes the blocks that replace one intro, at position `at` of the page, and checks they hold its content. */
async function replaceIntro(db: Db, store: Store, intro: Intro, at: number): Promise<Block[]> {
  const table = (block: string) => `${store.page}_blocks_${block}`

  const insert = async (block: string, path: string, order: number, field?: [string, string | null]) => {
    const [column, value] = field ?? ['block_name', null]
    const [row] = await db.all<{ id: string | number; value: string | null }>(sql`
      insert into ${name(table(block))} (_order, _parent_id, _path, ${name(store.key)}, ${name(column)})
      values (${order}, ${intro.parent}, ${path}, ${newKey(intro, block)}, ${value})
      returning id, ${name(column)} as value`)
    if (row?.value !== value) throw new Error(`${block} did not arrive`)
    return { tbl: table(block), id: row.id }
  }

  const copyRows = async (from: string, to: Block, fields: [string, string]) => {
    const items = `${to.tbl}_items`
    const columns = sql.join([store.key, ...fields].map(name), sql`, `)
    await db.run(sql`
      insert into ${name(items)} (_order, _parent_id, ${columns})
      select _order, ${to.id}, ${columns} from ${name(from)} where _parent_id = ${intro.id}`)
    if (!same(await rows(db, store, from, intro.id, fields), await rows(db, store, items, to.id, fields)))
      throw new Error(`rows of ${from} did not arrive`)
  }

  const timeline = `${introTable(store)}_timeline`
  const values = `${introTable(store)}_values`

  // The split keeps its default, 3:2, the closest to the old layout.
  const blocks = [await insert('columns', store.root, at + 1, ['block_name', intro.block_name])]
  const column = `${store.root}.${at}`
  let left = 0
  if (intro.body && intro.body !== 'null') await insert('prose', `${column}.left`, ++left, ['body', intro.body])
  if (intro.quote) await insert('quote', `${column}.left`, ++left, ['text', intro.quote])
  if ((await rows(db, store, timeline, intro.id, ['year', 'text'])).length) {
    const block = await insert('timeline', `${column}.right`, 1, ['title', intro.timeline_title])
    await copyRows(timeline, block, ['year', 'text'])
  }
  if ((await rows(db, store, values, intro.id, ['title', 'text'])).length) {
    const block = await insert('values', store.root, at + 2)
    await copyRows(values, block, ['title', 'text'])
    blocks.push(block)
  }

  await db.run(sql`delete from ${name(timeline)} where _parent_id = ${intro.id}`)
  await db.run(sql`delete from ${name(values)} where _parent_id = ${intro.id}`)
  await db.run(sql`delete from ${name(introTable(store))} where id = ${intro.id}`)
  return blocks
}

/** Moves a block to another position, together with what sits inside it (`layout.3.left` → `layout.4.left`). */
async function moveBlock(db: Db, store: Store, tables: string[], page: number, block: Block, from: number, to: number) {
  await db.run(sql`update ${name(block.tbl)} set _order = ${to + 1} where id = ${block.id}`)
  if (from === to) return
  const [oldPath, newPath] = [`${store.root}.${from}.`, `${store.root}.${to}.`]
  for (const table of tables) {
    await db.run(sql`
      update ${name(table)} set _path = ${newPath} || substr(_path, ${oldPath.length + 1})
      where _parent_id = ${page} and substr(_path, 1, ${oldPath.length}) = ${oldPath}`)
  }
}

async function convertPage(db: Db, store: Store, tables: string[], intros: Intro[]) {
  const [first] = intros
  if (!first) throw new Error('a page without a "Verein Intro" has nothing to convert')
  const page = first.parent
  const misplaced = intros.find((i) => i.path !== store.root)
  if (misplaced) throw new Error(`"Verein Intro" in an unexpected place (${misplaced.path})`)

  const before = await topLevel(db, store, tables, page)
  const introOf = (b: Block) => (b.tbl === introTable(store) ? intros.find((i) => i.id === b.id) : undefined)

  // An intro with value cards becomes two blocks, so everything below it moves down by one.
  let next = 0
  const moves: { block: Block; from: number; to: number }[] = []
  for (const [from, block] of before.entries()) {
    moves.push({ block, from, to: next })
    const intro = introOf(block)
    const cards = intro ? await rows(db, store, `${introTable(store)}_values`, intro.id, ['title', 'text']) : []
    next += cards.length ? 2 : 1
  }

  // From the bottom up, so a block never lands on a position that is still taken.
  const expected: Block[] = []
  for (const { block, from, to } of moves.reverse()) {
    const intro = introOf(block)
    if (intro) {
      expected.unshift(...(await replaceIntro(db, store, intro, to)))
    } else {
      await moveBlock(db, store, tables, page, block, from, to)
      expected.unshift(block)
    }
  }

  const ids = (blocks: Block[]) => blocks.map((b) => [b.tbl, b.id])
  if (!same(ids(await topLevel(db, store, tables, page)), ids(expected))) throw new Error('the block order changed')
}

/** Converts every page (or version) that still has the block; returns how many. */
async function convertAll(db: Db, store: Store): Promise<number> {
  const tables = await blockTables(db, store)
  if (!tables.includes(introTable(store))) return 0 // ran before

  const intros = await db.all<Intro & { page: string }>(sql`
    select i.id, i.${name(store.key)} as key, i._parent_id as parent, i._path as path, i.body, i.quote,
      i.timeline_title, i.block_name,
      '"' || coalesce(p.${name(store.title)}, '') || '" (/' || coalesce(p.${name(store.slug)}, '') || ')' as page
    from ${name(introTable(store))} i join ${name(store.page)} p on p.id = i._parent_id
    order by i._parent_id, i._order`)

  const pages = new Set(intros.map((i) => i.parent))
  for (const id of pages) {
    const ofPage = intros.filter((i) => i.parent === id)
    try {
      await convertPage(db, store, tables, ofPage)
    } catch (err) {
      const where = `${ofPage[0]?.page}, ${store.page} id ${id}`
      const why = err instanceof Error ? (err.cause instanceof Error ? err.cause.message : err.message) : String(err)
      throw new Error(`Page ${where}: "Verein Intro" can't be converted, nothing was changed. ${why}`, { cause: err })
    }
  }
  return pages.size
}

export async function up({ db, payload }: MigrateUpArgs): Promise<void> {
  await db.transaction(async (tx) => {
    const live = await convertAll(tx, LIVE)
    const versions = await convertAll(tx, HISTORY)
    if (live + versions) payload.logger.info(`Verein Intro: converted ${live} page(s) and ${versions} version(s)`)

    for (const store of [LIVE, HISTORY]) {
      for (const table of ['_timeline', '_values', '']) {
        await tx.run(sql`DROP TABLE IF EXISTS ${name(introTable(store) + table)}`)
      }
    }
  })
}

/** Brings back the empty tables; converted pages stay converted. */
export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.run(sql`CREATE TABLE \`pages_blocks_verein_intro_timeline\` (
  	\`_order\` integer NOT NULL,
  	\`_parent_id\` text NOT NULL,
  	\`id\` text PRIMARY KEY NOT NULL,
  	\`year\` text,
  	\`text\` text,
  	FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_blocks_verein_intro\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`pages_blocks_verein_intro_timeline_order_idx\` ON \`pages_blocks_verein_intro_timeline\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_verein_intro_timeline_parent_id_idx\` ON \`pages_blocks_verein_intro_timeline\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_verein_intro_values\` (
  	\`_order\` integer NOT NULL,
  	\`_parent_id\` text NOT NULL,
  	\`id\` text PRIMARY KEY NOT NULL,
  	\`title\` text,
  	\`text\` text,
  	FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_blocks_verein_intro\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`pages_blocks_verein_intro_values_order_idx\` ON \`pages_blocks_verein_intro_values\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_verein_intro_values_parent_id_idx\` ON \`pages_blocks_verein_intro_values\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_verein_intro\` (
  	\`_order\` integer NOT NULL,
  	\`_parent_id\` integer NOT NULL,
  	\`_path\` text NOT NULL,
  	\`id\` text PRIMARY KEY NOT NULL,
  	\`body\` text,
  	\`quote\` text,
  	\`timeline_title\` text DEFAULT 'DIE KURZE GESCHICHTE',
  	\`block_name\` text,
  	FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`pages_blocks_verein_intro_order_idx\` ON \`pages_blocks_verein_intro\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_verein_intro_parent_id_idx\` ON \`pages_blocks_verein_intro\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_verein_intro_path_idx\` ON \`pages_blocks_verein_intro\` (\`_path\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_verein_intro_timeline\` (
  	\`_order\` integer NOT NULL,
  	\`_parent_id\` integer NOT NULL,
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`year\` text,
  	\`text\` text,
  	\`_uuid\` text,
  	FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_blocks_verein_intro\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_verein_intro_timeline_order_idx\` ON \`_pages_v_blocks_verein_intro_timeline\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_verein_intro_timeline_parent_id_idx\` ON \`_pages_v_blocks_verein_intro_timeline\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_verein_intro_values\` (
  	\`_order\` integer NOT NULL,
  	\`_parent_id\` integer NOT NULL,
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`title\` text,
  	\`text\` text,
  	\`_uuid\` text,
  	FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_blocks_verein_intro\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_verein_intro_values_order_idx\` ON \`_pages_v_blocks_verein_intro_values\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_verein_intro_values_parent_id_idx\` ON \`_pages_v_blocks_verein_intro_values\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_verein_intro\` (
  	\`_order\` integer NOT NULL,
  	\`_parent_id\` integer NOT NULL,
  	\`_path\` text NOT NULL,
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`body\` text,
  	\`quote\` text,
  	\`timeline_title\` text DEFAULT 'DIE KURZE GESCHICHTE',
  	\`_uuid\` text,
  	\`block_name\` text,
  	FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_verein_intro_order_idx\` ON \`_pages_v_blocks_verein_intro\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_verein_intro_parent_id_idx\` ON \`_pages_v_blocks_verein_intro\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_verein_intro_path_idx\` ON \`_pages_v_blocks_verein_intro\` (\`_path\`);`)
}
