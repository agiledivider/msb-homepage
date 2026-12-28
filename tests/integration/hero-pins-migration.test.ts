/** S5.47: the migration pins nothing, keeps the hero settings, and lets a pinned entry be deleted. */
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, it } from 'vitest'
import { migrations } from '@/migrations'
import { elementAt } from '../helpers/elementAt'
import { migrate, open } from '../helpers/pageRows'

it('adds the pins to the existing hero settings, and takes them away again', async () => {
  const index = migrations.findIndex((m) => m.name.endsWith('_hero_pins'))
  const migration = elementAt(migrations, index)
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'msb-pins-')), 'before.db')
  const db = open(file)
  for (const m of migrations.slice(0, index)) await migrate(m, db)

  const raw = new DatabaseSync(file, { enableForeignKeyConstraints: true })
  raw.exec(`insert into hero_settings (id, headline) values (1, 'Bau mit');
    insert into blog (id, title) values (1, 'Beitrag');
    insert into events (id, title, date) values (2, 'Event', '2027-01-12');`)
  const settings = () => raw.prepare('select * from hero_settings').all()
  const before = settings()

  await migrate(migration, db)
  const none = { pinned_post_id: null, pinned_post_until: null, pinned_event_id: null }
  expect(settings()).toEqual([{ ...before[0], ...none }])

  raw.exec('update hero_settings set pinned_post_id = 1, pinned_event_id = 2; delete from blog; delete from events')
  expect(settings()).toEqual([{ ...before[0], ...none }])

  await migration.down({ db } as never)
  expect(settings()).toEqual(before)
  raw.close()
})
