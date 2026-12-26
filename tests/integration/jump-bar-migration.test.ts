/**
 * S3.6: the migration that brings the Sprungleiste puts it on /verein once, live
 * and in the newest version, and never again; everything else on the page stays.
 */
import { copyFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { migrations } from '@/migrations'
import { doc, p, t } from '@/seed/lexical'
import { elementAt } from '../helpers/elementAt'
import { type Block, dump, migrate, migrateUntil, open, putPage, putVersion, simplify } from '../helpers/pageRows'

const index = migrations.findIndex((m) => m.name === '20261225_221912_jump_bar')
const migration = elementAt(migrations, index)
const dir = mkdtempSync(path.join(tmpdir(), 'msb-jump-bar-'))
const template = path.join(dir, 'before.db')

const bar: Block = { type: 'jumpBar' }
const head: Block = { type: 'pageIntro', tag: 'T', tagColor: 'green', meta: null, headline: 'Kopf', lede: null }
const timeline = (title: string | null): Block => ({
  type: 'timeline',
  title,
  items: [
    { year: '2017', text: 'Gründung.' },
    { year: '2018', text: 'Eröffnung.' },
  ],
})
const columns = (n: string, title: string | null = 'DIE KURZE GESCHICHTE'): Block => ({
  type: 'columns',
  split: '3-2',
  left: [
    { type: 'prose', body: doc([p(t(n))]) },
    { type: 'quote', text: `Zitat ${n}` },
  ],
  right: [timeline(title)],
})
const values: Block = { type: 'values', items: [{ title: 'Für alle', text: null }] }
const after = 'Die kurze Geschichte'

let file: string
let count = 0
const edit = (change: (db: DatabaseSync) => void) => {
  const db = new DatabaseSync(file)
  change(db)
  db.close()
}
/** /verein is live; an editor's draft of it has another order and more text. Twelve blocks: positions with two digits. */
const long = Array.from({ length: 10 }, (_, i) => columns(`Teil ${i}`, `Titel ${i}`))
const fill = () =>
  edit((db) => {
    putPage(db, 1, 'verein', [head, columns('live'), values, ...long])
    putPage(db, 2, 'andere', [head, columns('andere')])
    putVersion(db, 11, 1, 'verein', [head, columns('alt')], false)
    putVersion(db, 12, 1, 'verein', [values, head, columns('Entwurf'), columns('neu', null)], true)
    putVersion(db, 13, 2, 'andere', [head, columns('andere')], true)
  })

/** Page and version layouts by id, as the site and the CMS read them. */
async function layouts() {
  vi.stubEnv('DATABASE_URI', `file:${file}`)
  vi.stubEnv('NODE_ENV', 'production') // no push: the schema must come from the migrations
  vi.resetModules()
  const { getPayloadClient } = await import('@/lib/getPayload')
  const payload = await getPayloadClient()
  try {
    const pages = await payload.find({ collection: 'pages', depth: 0, sort: 'id' })
    const versions = await payload.findVersions({ collection: 'pages', depth: 0, sort: 'id' })
    return Object.fromEntries([
      ...pages.docs.map((d) => [d.id, simplify(d.layout as never)]),
      ...versions.docs.map((d) => [d.id, simplify(d.version.layout as never)]),
    ])
  } finally {
    await payload.destroy()
    vi.unstubAllEnvs()
  }
}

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

describe('the Sprungleiste comes to /verein', () => {
  it('directly below the page intro, live and in the open draft, and changes nothing else', async () => {
    fill()
    await migrate(migration, open(file))
    // Later migrations may add columns the current config reads.
    for (const m of migrations.slice(index + 1)) await migrate(m, open(file))

    expect(await layouts()).toEqual({
      1: [head, bar, columns('live', after), values, ...long],
      2: [head, columns('andere', after)],
      11: [head, columns('alt', after)],
      12: [values, head, bar, columns('Entwurf', after), columns('neu', null)],
      13: [head, columns('andere', after)],
    })
    const db = dump(file)
    expect(elementAt(db._pages_v_blocks_jump_bar ?? [], 0)._uuid).toBe(elementAt(db.pages_blocks_jump_bar ?? [], 0).id)
  })

  it('at the top of a page without intro', async () => {
    edit((db) => putPage(db, 1, 'verein', [columns('a')]))
    await migrate(migration, open(file))
    const db = dump(file)
    expect(db.pages_blocks_jump_bar).toMatchObject([{ _order: 1, _path: 'layout' }])
    expect(db.pages_blocks_columns).toMatchObject([{ _order: 2 }])
    expect(db.pages_blocks_prose).toMatchObject([{ _path: 'layout.1.left' }])
  })

  it('nowhere when there is no /verein', async () => {
    edit((db) => putPage(db, 2, 'andere', [head]))
    await migrate(migration, open(file))
    expect(dump(file).pages_blocks_jump_bar).toEqual([])
  })

  it('once: a second run changes nothing, also after an editor removed the bar', async () => {
    fill()
    await migrate(migration, open(file))
    const once = dump(file)
    await migrate(migration, open(file))
    expect(dump(file)).toEqual(once)

    edit((db) => db.exec('delete from pages_blocks_jump_bar'))
    const removed = dump(file)
    await migrate(migration, open(file))
    expect(dump(file)).toEqual(removed)
  })

  it('completely or not at all: an interruption at any statement leaves the database as it was', async () => {
    fill()
    const before = dump(file)
    const complete = path.join(dir, 'complete.db')
    copyFileSync(file, complete)
    const statements = await migrateUntil(migration, complete, 0)
    expect(statements).toBeGreaterThan(50)

    for (let stop = 1; stop <= statements; stop += 1) {
      await expect(migrateUntil(migration, file, stop)).rejects.toThrow('interrupted')
      expect(dump(file), `after statement ${stop}`).toEqual(before)
    }
    await migrateUntil(migration, file, 0)
    expect(dump(file)).toEqual(dump(complete))
  })

  it('can be taken back', async () => {
    fill()
    const before = dump(file)
    await migrate(migration, open(file))
    const db = open(file)
    await migration.down({ db } as unknown as Parameters<typeof migration.down>[0])
    // The title column has moved to the end; its place in the table means nothing.
    expect(dump(file)).toEqual(before)
  })
})
