import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-sqlite'

/**
 * S5.34: cancel an event, with a reason and a replacement. No existing event is
 * cancelled. "ON DELETE set null" is added by hand: the generator leaves it out
 * of ADD COLUMN, and an event that replaces another could not be deleted.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`events\` ADD \`cancelled\` integer DEFAULT false;`)
  await db.run(sql`ALTER TABLE \`events\` ADD \`cancel_reason\` text;`)
  await db.run(
    sql`ALTER TABLE \`events\` ADD \`replacement_id\` integer REFERENCES events(id) ON UPDATE no action ON DELETE set null;`,
  )
  await db.run(sql`CREATE INDEX \`events_replacement_idx\` ON \`events\` (\`replacement_id\`);`)
  await db.run(sql`ALTER TABLE \`_events_v\` ADD \`version_cancelled\` integer DEFAULT false;`)
  await db.run(sql`ALTER TABLE \`_events_v\` ADD \`version_cancel_reason\` text;`)
  await db.run(
    sql`ALTER TABLE \`_events_v\` ADD \`version_replacement_id\` integer REFERENCES events(id) ON UPDATE no action ON DELETE set null;`,
  )
  await db.run(
    sql`CREATE INDEX \`_events_v_version_version_replacement_idx\` ON \`_events_v\` (\`version_replacement_id\`);`,
  )
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.run(sql`DROP INDEX \`events_replacement_idx\`;`)
  await db.run(sql`ALTER TABLE \`events\` DROP COLUMN \`replacement_id\`;`)
  await db.run(sql`ALTER TABLE \`events\` DROP COLUMN \`cancel_reason\`;`)
  await db.run(sql`ALTER TABLE \`events\` DROP COLUMN \`cancelled\`;`)
  await db.run(sql`DROP INDEX \`_events_v_version_version_replacement_idx\`;`)
  await db.run(sql`ALTER TABLE \`_events_v\` DROP COLUMN \`version_replacement_id\`;`)
  await db.run(sql`ALTER TABLE \`_events_v\` DROP COLUMN \`version_cancel_reason\`;`)
  await db.run(sql`ALTER TABLE \`_events_v\` DROP COLUMN \`version_cancelled\`;`)
}
