/**
 * S3.8: the migration that drops the retired "Verein Intro" block turns every
 * use of it into general blocks first (live pages and version history), and
 * leaves the database as it was if anything goes wrong on the way.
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

const NAME = '20261225_220239_retire_verein_intro'
const index = migrations.findIndex((m) => m.name === NAME)
const migration = elementAt(migrations, index)
const dir = mkdtempSync(path.join(tmpdir(), 'msb-intro-'))
const template = path.join(dir, 'before.db')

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

const introTables = (d: object) => Object.keys(d).filter((n) => n.includes('verein_intro'))

let file: string
let count = 0
const edit = (change: (db: DatabaseSync) => void) => {
  const db = new DatabaseSync(file)
  change(db)
  db.close()
}
const fill = () =>
  edit((db) => {
    putPage(db, 1, 'intro', [head, full('v'), people, columns('v')])
    putPage(db, 2, 'mehrere', several)
    putPage(db, 3, 'ohne', untouched)
    putVersion(db, 11, 1, 'intro', [head, full('alt')], false)
    putVersion(db, 12, 1, 'intro', [full('Entwurf'), head, columns('v')], true)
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

    // Read it back like the site and the CMS do, with the schema of today.
    for (const m of migrations.slice(index + 1)) await migrate(m, open(file))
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
    const runUntil = (failAt: number) => migrateUntil(migration, file, failAt)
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
