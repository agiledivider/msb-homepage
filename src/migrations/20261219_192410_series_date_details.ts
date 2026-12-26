import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-sqlite'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.run(sql`CREATE TABLE \`events_series_overrides\` (
  	\`order\` integer NOT NULL,
  	\`parent_id\` integer NOT NULL,
  	\`value\` text,
  	\`id\` integer PRIMARY KEY NOT NULL,
  	FOREIGN KEY (\`parent_id\`) REFERENCES \`events\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`events_series_overrides_order_idx\` ON \`events_series_overrides\` (\`order\`);`)
  await db.run(sql`CREATE INDEX \`events_series_overrides_parent_idx\` ON \`events_series_overrides\` (\`parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_events_v_version_series_overrides\` (
  	\`order\` integer NOT NULL,
  	\`parent_id\` integer NOT NULL,
  	\`value\` text,
  	\`id\` integer PRIMARY KEY NOT NULL,
  	FOREIGN KEY (\`parent_id\`) REFERENCES \`_events_v\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_events_v_version_series_overrides_order_idx\` ON \`_events_v_version_series_overrides\` (\`order\`);`)
  await db.run(sql`CREATE INDEX \`_events_v_version_series_overrides_parent_idx\` ON \`_events_v_version_series_overrides\` (\`parent_id\`);`)
  await db.run(sql`ALTER TABLE \`events\` ADD \`series_note\` text;`)
  await db.run(sql`ALTER TABLE \`_events_v\` ADD \`version_series_note\` text;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.run(sql`DROP TABLE \`events_series_overrides\`;`)
  await db.run(sql`DROP TABLE \`_events_v_version_series_overrides\`;`)
  await db.run(sql`ALTER TABLE \`events\` DROP COLUMN \`series_note\`;`)
  await db.run(sql`ALTER TABLE \`_events_v\` DROP COLUMN \`version_series_note\`;`)
}
