/**
 * S3.8: the migration that drops the retired "Verein Intro" block turns every
 * use of it into general blocks first (live pages and version history), and
 * leaves the database as it was if anything goes wrong on the way.
 */
import { copyFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { drizzle } from '@payloadcms/db-sqlite/drizzle/libsql'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { migrations } from '@/migrations'
import { doc, p, t } from '@/seed/lexical'

const NAME = '20261225_220239_retire_verein_intro'
const index = migrations.findIndex((m) => m.name === NAME)
const migration = migrations[index]
const dir = mkdtempSync(path.join(tmpdir(), 'msb-intro-'))
const template = path.join(dir, 'before.db')

type Migration = (typeof migrations)[number]
type Args = Parameters<Migration['up']>[0]
const open = (file: string) => drizzle({ connection: { url: `file:${file}` } })
const migrate = (m: Migration, db: unknown) => m.up({ db, payload: { logger: { info() {} } } } as unknown as Args)

// ── Test data: page layouts written the way Payload stores them ─────────────
type Row = Record<string, string | null>
type Block = { type: string; name?: string; left?: Block[]; right?: Block[] } & Record<string, unknown>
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

function putPage(db: DatabaseSync, id: number, slug: string, layout: Block[]) {
  insert(db, 'pages', { id, title: `Seite ${slug}`, slug, _status: 'published', review_status: 'approved' })
  putBlocks(db, 'pages', id, 'layout', layout)
}

function putVersion(db: DatabaseSync, id: number, page: number, slug: string, layout: Block[], latest: boolean) {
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

// ── Content ─────────────────────────────────────────────────────────────────
const text = (s: string) => doc([p(t(s))])
const timeline = [
  { year: '2017', text: 'Gründung.' },
  { year: '2018', text: "Eröffnung mit 'Hochkomma'\nund Umbruch." },
  { year: null, text: 'Ohne Jahr.' },
]
const cards = [
  { title: 'Für alle', text: 'Jede:r ist willkommen.' },
  { title: 'Nur Titel', text: null },
]
const full = (n: string): Block => ({
  type: 'vereinIntro',
  name: `Intro ${n}`,
  body: text(`Text ${n}`),
  quote: `Zitat ${n}`,
  timelineTitle: `TITEL ${n}`,
  timeline,
  values: cards,
})
const fullAfter = (n: string): Block[] => [
  {
    type: 'columns',
    name: `Intro ${n}`,
    split: '3-2',
    left: [
      { type: 'prose', body: text(`Text ${n}`) },
      { type: 'quote', text: `Zitat ${n}` },
    ],
    right: [{ type: 'timeline', title: `TITEL ${n}`, items: timeline }],
  },
  { type: 'values', items: cards },
]
const head: Block = { type: 'pageIntro', tag: 'T', tagColor: 'green', meta: null, headline: 'Kopf', lede: null }
const columns = (n: string): Block => ({
  type: 'columns',
  split: '1-2',
  left: [{ type: 'prose', body: text(`links ${n}`) }],
  right: [
    {
      type: 'people',
      tag: 'V',
      heading: `Menschen ${n}`,
      intro: null,
      people: [{ name: 'A', role: 'B', email: null }],
    },
    { type: 'quote', text: `rechts ${n}` },
  ],
})
const people: Block = {
  type: 'people',
  tag: 'V',
  heading: 'Menschen',
  intro: null,
  people: [{ name: 'Eva', role: 'Vorstand', email: null }],
}

const several: Block[] = [
  full('1'),
  columns('a'),
  { type: 'vereinIntro', body: text('nur Text'), quote: '', timelineTitle: 'ohne Einträge' },
  columns('b'),
  { type: 'vereinIntro', body: null, quote: null, timelineTitle: null, timeline },
  full('2'),
  { type: 'vereinIntro', body: null, quote: null, values: cards },
  columns('c'),
]
const severalAfter: Block[] = [
  ...fullAfter('1'),
  columns('a'),
  { type: 'columns', split: '3-2', left: [{ type: 'prose', body: text('nur Text') }] },
  columns('b'),
  { type: 'columns', split: '3-2', right: [{ type: 'timeline', title: null, items: timeline }] },
  ...fullAfter('2'),
  { type: 'columns', split: '3-2' },
  { type: 'values', items: cards },
  columns('c'),
]
const untouched: Block[] = [head, columns('x'), { type: 'values', items: cards }]

/** What Payload returns, reduced to the notation above. */
function simplify(blocks: Record<string, unknown>[] | null | undefined): Block[] {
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
function dump(file: string) {
  const db = new DatabaseSync(file, { readOnly: true })
  const tables = db
    .prepare(`select name from sqlite_master where type = 'table' and name not like 'sqlite_%' order by name`)
    .all()
    .map((r) => String(r.name))
  const all = Object.fromEntries(tables.map((n) => [n, db.prepare(`select * from "${n}"`).all()]))
  db.close()
  return all
}
const introTables = (d: object) => Object.keys(d).filter((n) => n.includes('verein_intro'))

let file: string
const edit = (change: (db: DatabaseSync) => void) => {
  const db = new DatabaseSync(file)
  change(db)
  db.close()
}
const fill = () =>
  edit((db) => {
    putPage(db, 1, 'verein', [head, full('v'), people, columns('v')])
    putPage(db, 2, 'mehrere', several)
    putPage(db, 3, 'ohne', untouched)
    putVersion(db, 11, 1, 'verein', [head, full('alt')], false)
    putVersion(db, 12, 1, 'verein', [full('Entwurf'), head, columns('v')], true)
    putVersion(db, 13, 2, 'mehrere', several, true)
    putVersion(db, 14, 3, 'ohne', untouched, true)
  })

beforeAll(async () => {
  expect(index).toBeGreaterThan(0)
  const db = open(template)
  for (const m of migrations.slice(0, index)) await migrate(m, db)
  db.$client.close()
})

beforeEach(() => {
  count += 1
  file = path.join(dir, `case-${count}.db`)
  copyFileSync(template, file)
})

describe('dropping the Verein Intro block', () => {
  it('turns every use into general blocks: all pages, all versions, all fields, in the same order', async () => {
    fill()
    await migrate(migration, open(file))
    expect(introTables(dump(file))).toEqual([])

    // Read it back like the site and the CMS do.
    vi.stubEnv('DATABASE_URI', `file:${file}`)
    vi.stubEnv('NODE_ENV', 'production') // no push: the schema must come from the migrations
    const { getPayloadClient } = await import('@/lib/getPayload')
    const payload = await getPayloadClient()
    try {
      const pages = await payload.find({ collection: 'pages', depth: 0, sort: 'id' })
      const layouts = pages.docs.map((d) => simplify(d.layout as never))
      expect(layouts[0]).toEqual([head, ...fullAfter('v'), people, columns('v')])
      expect(layouts[1]).toEqual(severalAfter)
      expect(layouts[2]).toEqual(untouched)

      const versions = await payload.findVersions({ collection: 'pages', depth: 0, sort: 'id' })
      const old = versions.docs.map((d) => simplify(d.version.layout as never))
      expect(old[0]).toEqual([head, ...fullAfter('alt')])
      expect(old[1]).toEqual([...fullAfter('Entwurf'), head, columns('v')])
      expect(old[2]).toEqual(severalAfter)
      expect(old[3]).toEqual(untouched)
    } finally {
      await payload.destroy()
      vi.unstubAllEnvs()
    }
  })

  it('changes no content when no page uses the block', async () => {
    edit((db) => {
      putPage(db, 3, 'ohne', untouched)
      putVersion(db, 14, 3, 'ohne', untouched, true)
    })
    const before = dump(file)
    await migrate(migration, open(file))
    const after = dump(file)
    for (const table of introTables(before)) delete before[table]
    expect(after).toEqual(before)
  })

  it('is harmless when it runs again', async () => {
    fill()
    await migrate(migration, open(file))
    const once = dump(file)
    await migrate(migration, open(file))
    expect(dump(file)).toEqual(once)
  })

  it('changes nothing when it dies at any statement, and the next run finishes the job', async () => {
    fill()
    const before = dump(file)
    /** Runs the migration with a database that fails at statement `failAt`; returns how many ran. */
    const runUntil = async (failAt: number) => {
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
    const work = file
    const complete = path.join(dir, 'complete.db')
    copyFileSync(work, complete)
    file = complete
    const statements = await runUntil(0)
    const done = dump(complete)
    file = work

    expect(statements).toBeGreaterThan(100)
    // Every 7th statement and the last ones (the drops): all kinds of steps, in reasonable time.
    const stops = Array.from({ length: statements }, (_, i) => i + 1).filter((i) => i % 7 === 0 || i > statements - 6)
    for (const stop of stops) {
      await expect(runUntil(stop)).rejects.toThrow('interrupted')
      expect(dump(work), `after statement ${stop}`).toEqual(before)
    }
    await runUntil(0)
    expect(dump(work)).toEqual(done)
  })

  it('names the page it cannot convert, and drops nothing', async () => {
    fill()
    edit((db) => db.exec(`update pages_blocks_verein_intro set _path = 'layout.9.left' where _parent_id = 2`))
    const before = dump(file)
    await expect(migrate(migration, open(file))).rejects.toThrow(
      /"Seite mehrere" \(\/mehrere\), pages id 2.*unexpected/,
    )
    expect(dump(file)).toEqual(before)
  })
})
