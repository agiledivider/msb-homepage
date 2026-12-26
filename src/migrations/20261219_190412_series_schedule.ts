import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-sqlite'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.run(sql`CREATE TABLE \`series_schedule_extra_dates\` (
  	\`_order\` integer NOT NULL,
  	\`_parent_id\` integer NOT NULL,
  	\`id\` text PRIMARY KEY NOT NULL,
  	\`date\` text,
  	FOREIGN KEY (\`_parent_id\`) REFERENCES \`series\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`series_schedule_extra_dates_order_idx\` ON \`series_schedule_extra_dates\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`series_schedule_extra_dates_parent_id_idx\` ON \`series_schedule_extra_dates\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`series_schedule_pauses\` (
  	\`_order\` integer NOT NULL,
  	\`_parent_id\` integer NOT NULL,
  	\`id\` text PRIMARY KEY NOT NULL,
  	\`from\` text,
  	\`to\` text,
  	FOREIGN KEY (\`_parent_id\`) REFERENCES \`series\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`series_schedule_pauses_order_idx\` ON \`series_schedule_pauses\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`series_schedule_pauses_parent_id_idx\` ON \`series_schedule_pauses\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_series_v_version_schedule_extra_dates\` (
  	\`_order\` integer NOT NULL,
  	\`_parent_id\` integer NOT NULL,
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`date\` text,
  	\`_uuid\` text,
  	FOREIGN KEY (\`_parent_id\`) REFERENCES \`_series_v\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_series_v_version_schedule_extra_dates_order_idx\` ON \`_series_v_version_schedule_extra_dates\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_series_v_version_schedule_extra_dates_parent_id_idx\` ON \`_series_v_version_schedule_extra_dates\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_series_v_version_schedule_pauses\` (
  	\`_order\` integer NOT NULL,
  	\`_parent_id\` integer NOT NULL,
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`from\` text,
  	\`to\` text,
  	\`_uuid\` text,
  	FOREIGN KEY (\`_parent_id\`) REFERENCES \`_series_v\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_series_v_version_schedule_pauses_order_idx\` ON \`_series_v_version_schedule_pauses\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_series_v_version_schedule_pauses_parent_id_idx\` ON \`_series_v_version_schedule_pauses\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`series_skips\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`series_id\` integer NOT NULL,
  	\`date\` text NOT NULL,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	FOREIGN KEY (\`series_id\`) REFERENCES \`series\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`CREATE INDEX \`series_skips_series_idx\` ON \`series_skips\` (\`series_id\`);`)
  await db.run(sql`CREATE INDEX \`series_skips_updated_at_idx\` ON \`series_skips\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`series_skips_created_at_idx\` ON \`series_skips\` (\`created_at\`);`)
  await db.run(sql`ALTER TABLE \`events\` ADD \`series_slot\` text;`)
  await db.run(sql`CREATE INDEX \`events_series_slot_idx\` ON \`events\` (\`series_slot\`);`)
  await db.run(sql`ALTER TABLE \`_events_v\` ADD \`version_series_slot\` text;`)
  await db.run(sql`CREATE INDEX \`_events_v_version_version_series_slot_idx\` ON \`_events_v\` (\`version_series_slot\`);`)
  await db.run(sql`ALTER TABLE \`series\` ADD \`time_label\` text;`)
  await db.run(sql`ALTER TABLE \`series\` ADD \`schedule_kind\` text DEFAULT 'none';`)
  await db.run(sql`ALTER TABLE \`series\` ADD \`schedule_start_date\` text;`)
  await db.run(sql`ALTER TABLE \`series\` ADD \`schedule_nth\` text;`)
  await db.run(sql`ALTER TABLE \`series\` ADD \`schedule_weekday\` text;`)
  await db.run(sql`ALTER TABLE \`series\` ADD \`schedule_interval\` numeric DEFAULT 2;`)
  await db.run(sql`ALTER TABLE \`series\` ADD \`schedule_day_of_month\` numeric;`)
  await db.run(sql`ALTER TABLE \`_series_v\` ADD \`version_time_label\` text;`)
  await db.run(sql`ALTER TABLE \`_series_v\` ADD \`version_schedule_kind\` text DEFAULT 'none';`)
  await db.run(sql`ALTER TABLE \`_series_v\` ADD \`version_schedule_start_date\` text;`)
  await db.run(sql`ALTER TABLE \`_series_v\` ADD \`version_schedule_nth\` text;`)
  await db.run(sql`ALTER TABLE \`_series_v\` ADD \`version_schedule_weekday\` text;`)
  await db.run(sql`ALTER TABLE \`_series_v\` ADD \`version_schedule_interval\` numeric DEFAULT 2;`)
  await db.run(sql`ALTER TABLE \`_series_v\` ADD \`version_schedule_day_of_month\` numeric;`)
  await db.run(sql`ALTER TABLE \`payload_locked_documents_rels\` ADD \`series_skips_id\` integer REFERENCES series_skips(id);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_series_skips_id_idx\` ON \`payload_locked_documents_rels\` (\`series_skips_id\`);`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.run(sql`DROP TABLE \`series_schedule_extra_dates\`;`)
  await db.run(sql`DROP TABLE \`series_schedule_pauses\`;`)
  await db.run(sql`DROP TABLE \`_series_v_version_schedule_extra_dates\`;`)
  await db.run(sql`DROP TABLE \`_series_v_version_schedule_pauses\`;`)
  await db.run(sql`DROP TABLE \`series_skips\`;`)
  await db.run(sql`PRAGMA foreign_keys=OFF;`)
  await db.run(sql`CREATE TABLE \`__new_payload_locked_documents_rels\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`order\` integer,
  	\`parent_id\` integer NOT NULL,
  	\`path\` text NOT NULL,
  	\`blog_id\` integer,
  	\`events_id\` integer,
  	\`series_id\` integer,
  	\`pages_id\` integer,
  	\`workshops_id\` integer,
  	\`media_id\` integer,
  	\`stat_pages_id\` integer,
  	\`stat_sources_id\` integer,
  	\`preview_shares_id\` integer,
  	\`permissions_id\` integer,
  	\`roles_id\` integer,
  	\`payload_mcp_api_keys_id\` integer,
  	\`users_id\` integer,
  	\`payload_folders_id\` integer,
  	FOREIGN KEY (\`parent_id\`) REFERENCES \`payload_locked_documents\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`blog_id\`) REFERENCES \`blog\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`events_id\`) REFERENCES \`events\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`series_id\`) REFERENCES \`series\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`pages_id\`) REFERENCES \`pages\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`workshops_id\`) REFERENCES \`workshops\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`media_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`stat_pages_id\`) REFERENCES \`stat_pages\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`stat_sources_id\`) REFERENCES \`stat_sources\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`preview_shares_id\`) REFERENCES \`preview_shares\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`permissions_id\`) REFERENCES \`permissions\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`roles_id\`) REFERENCES \`roles\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`payload_mcp_api_keys_id\`) REFERENCES \`payload_mcp_api_keys\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`users_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`payload_folders_id\`) REFERENCES \`payload_folders\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`INSERT INTO \`__new_payload_locked_documents_rels\`("id", "order", "parent_id", "path", "blog_id", "events_id", "series_id", "pages_id", "workshops_id", "media_id", "stat_pages_id", "stat_sources_id", "preview_shares_id", "permissions_id", "roles_id", "payload_mcp_api_keys_id", "users_id", "payload_folders_id") SELECT "id", "order", "parent_id", "path", "blog_id", "events_id", "series_id", "pages_id", "workshops_id", "media_id", "stat_pages_id", "stat_sources_id", "preview_shares_id", "permissions_id", "roles_id", "payload_mcp_api_keys_id", "users_id", "payload_folders_id" FROM \`payload_locked_documents_rels\`;`)
  await db.run(sql`DROP TABLE \`payload_locked_documents_rels\`;`)
  await db.run(sql`ALTER TABLE \`__new_payload_locked_documents_rels\` RENAME TO \`payload_locked_documents_rels\`;`)
  await db.run(sql`PRAGMA foreign_keys=ON;`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_order_idx\` ON \`payload_locked_documents_rels\` (\`order\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_parent_idx\` ON \`payload_locked_documents_rels\` (\`parent_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_path_idx\` ON \`payload_locked_documents_rels\` (\`path\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_blog_id_idx\` ON \`payload_locked_documents_rels\` (\`blog_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_events_id_idx\` ON \`payload_locked_documents_rels\` (\`events_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_series_id_idx\` ON \`payload_locked_documents_rels\` (\`series_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_pages_id_idx\` ON \`payload_locked_documents_rels\` (\`pages_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_workshops_id_idx\` ON \`payload_locked_documents_rels\` (\`workshops_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_media_id_idx\` ON \`payload_locked_documents_rels\` (\`media_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_stat_pages_id_idx\` ON \`payload_locked_documents_rels\` (\`stat_pages_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_stat_sources_id_idx\` ON \`payload_locked_documents_rels\` (\`stat_sources_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_preview_shares_id_idx\` ON \`payload_locked_documents_rels\` (\`preview_shares_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_permissions_id_idx\` ON \`payload_locked_documents_rels\` (\`permissions_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_roles_id_idx\` ON \`payload_locked_documents_rels\` (\`roles_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_payload_mcp_api_keys_id_idx\` ON \`payload_locked_documents_rels\` (\`payload_mcp_api_keys_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_users_id_idx\` ON \`payload_locked_documents_rels\` (\`users_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_payload_folders_id_idx\` ON \`payload_locked_documents_rels\` (\`payload_folders_id\`);`)
  await db.run(sql`DROP INDEX \`events_series_slot_idx\`;`)
  await db.run(sql`ALTER TABLE \`events\` DROP COLUMN \`series_slot\`;`)
  await db.run(sql`DROP INDEX \`_events_v_version_version_series_slot_idx\`;`)
  await db.run(sql`ALTER TABLE \`_events_v\` DROP COLUMN \`version_series_slot\`;`)
  await db.run(sql`ALTER TABLE \`series\` DROP COLUMN \`time_label\`;`)
  await db.run(sql`ALTER TABLE \`series\` DROP COLUMN \`schedule_kind\`;`)
  await db.run(sql`ALTER TABLE \`series\` DROP COLUMN \`schedule_start_date\`;`)
  await db.run(sql`ALTER TABLE \`series\` DROP COLUMN \`schedule_nth\`;`)
  await db.run(sql`ALTER TABLE \`series\` DROP COLUMN \`schedule_weekday\`;`)
  await db.run(sql`ALTER TABLE \`series\` DROP COLUMN \`schedule_interval\`;`)
  await db.run(sql`ALTER TABLE \`series\` DROP COLUMN \`schedule_day_of_month\`;`)
  await db.run(sql`ALTER TABLE \`_series_v\` DROP COLUMN \`version_time_label\`;`)
  await db.run(sql`ALTER TABLE \`_series_v\` DROP COLUMN \`version_schedule_kind\`;`)
  await db.run(sql`ALTER TABLE \`_series_v\` DROP COLUMN \`version_schedule_start_date\`;`)
  await db.run(sql`ALTER TABLE \`_series_v\` DROP COLUMN \`version_schedule_nth\`;`)
  await db.run(sql`ALTER TABLE \`_series_v\` DROP COLUMN \`version_schedule_weekday\`;`)
  await db.run(sql`ALTER TABLE \`_series_v\` DROP COLUMN \`version_schedule_interval\`;`)
  await db.run(sql`ALTER TABLE \`_series_v\` DROP COLUMN \`version_schedule_day_of_month\`;`)
}
