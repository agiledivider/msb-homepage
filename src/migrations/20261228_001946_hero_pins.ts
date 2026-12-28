import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-sqlite'

/**
 * S5.47: pin a post or an event in the start-page carousel. Nothing is pinned
 * afterwards. "ON DELETE set null" is added by hand: the generator leaves it out
 * of ADD COLUMN, and a pinned post or event could not be deleted.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(
    sql`ALTER TABLE \`hero_settings\` ADD \`pinned_post_id\` integer REFERENCES blog(id) ON UPDATE no action ON DELETE set null;`,
  )
  await db.run(sql`ALTER TABLE \`hero_settings\` ADD \`pinned_post_until\` text;`)
  await db.run(
    sql`ALTER TABLE \`hero_settings\` ADD \`pinned_event_id\` integer REFERENCES events(id) ON UPDATE no action ON DELETE set null;`,
  )
  await db.run(sql`CREATE INDEX \`hero_settings_pinned_post_idx\` ON \`hero_settings\` (\`pinned_post_id\`);`)
  await db.run(sql`CREATE INDEX \`hero_settings_pinned_event_idx\` ON \`hero_settings\` (\`pinned_event_id\`);`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.run(sql`DROP INDEX \`hero_settings_pinned_post_idx\`;`)
  await db.run(sql`DROP INDEX \`hero_settings_pinned_event_idx\`;`)
  await db.run(sql`ALTER TABLE \`hero_settings\` DROP COLUMN \`pinned_post_id\`;`)
  await db.run(sql`ALTER TABLE \`hero_settings\` DROP COLUMN \`pinned_post_until\`;`)
  await db.run(sql`ALTER TABLE \`hero_settings\` DROP COLUMN \`pinned_event_id\`;`)
}
