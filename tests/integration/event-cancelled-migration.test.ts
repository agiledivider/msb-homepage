/** S5.34: the migration cancels nothing, changes no event, and lets a replacement be deleted. */
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, it } from 'vitest'
import { migrations } from '@/migrations'
import { elementAt } from '../helpers/elementAt'
import { migrate, open } from '../helpers/pageRows'

it('adds the switch to existing events and versions, and takes it away again', async () => {
  const index = migrations.findIndex((m) => m.name.endsWith('_event_cancelled'))
  const migration = elementAt(migrations, index)
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'msb-cancelled-')), 'before.db')
  const db = open(file)
  for (const m of migrations.slice(0, index)) await migrate(m, db)

  const raw = new DatabaseSync(file, { enableForeignKeyConstraints: true })
  raw.exec(`insert into events (id, title, date) values (1, 'Alt', '2027-01-05'), (2, 'Ersatz', '2027-01-12');
    insert into _events_v (id, parent_id, version_title, latest) values (11, 1, 'Alt', 1);`)
  const rows = () => ({
    events: raw.prepare('select * from events order by id').all(),
    versions: raw.prepare('select * from _events_v order by id').all(),
  })
  const before = rows()

  await migrate(migration, db)
  const off = { cancelled: 0, cancel_reason: null, replacement_id: null }
  expect(rows().events).toEqual(before.events.map((e) => ({ ...e, ...off })))
  expect(rows().versions).toEqual([
    { ...before.versions[0], version_cancelled: 0, version_cancel_reason: null, version_replacement_id: null },
  ])

  raw.exec('update events set replacement_id = 2 where id = 1; delete from events where id = 2')
  expect(raw.prepare('select replacement_id from events').all()).toEqual([{ replacement_id: null }])

  await migration.down({ db } as never)
  expect(rows().events).toEqual([before.events[0]])
  expect(rows().versions).toEqual(before.versions)
  raw.close()
})
