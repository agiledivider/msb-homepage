import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-sqlite'

/**
 * S5.22: planned publications, and a publication date for events and pages.
 * Existing entries stay without a date. "ON DELETE cascade" is added by hand:
 * the generator leaves it out of ADD COLUMN.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(sql`CREATE TABLE \`scheduled_publications\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`doc_collection\` text NOT NULL,
  	\`doc_id\` numeric NOT NULL,
  	\`version\` numeric NOT NULL,
  	\`publish_at\` text NOT NULL,
  	\`replaces_live\` integer DEFAULT false NOT NULL,
  	\`problem\` text,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
  );
  `)
  await db.run(sql`CREATE INDEX \`scheduled_publications_publish_at_idx\` ON \`scheduled_publications\` (\`publish_at\`);`)
  await db.run(sql`CREATE INDEX \`scheduled_publications_updated_at_idx\` ON \`scheduled_publications\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`scheduled_publications_created_at_idx\` ON \`scheduled_publications\` (\`created_at\`);`)
  await db.run(sql`CREATE UNIQUE INDEX \`docCollection_docId_idx\` ON \`scheduled_publications\` (\`doc_collection\`,\`doc_id\`);`)
  await db.run(sql`ALTER TABLE \`events\` ADD \`published_at\` text;`)
  await db.run(sql`ALTER TABLE \`_events_v\` ADD \`version_published_at\` text;`)
  await db.run(sql`ALTER TABLE \`pages\` ADD \`published_at\` text;`)
  await db.run(sql`ALTER TABLE \`_pages_v\` ADD \`version_published_at\` text;`)
  await db.run(sql`ALTER TABLE \`payload_locked_documents_rels\` ADD \`scheduled_publications_id\` integer REFERENCES scheduled_publications(id) ON UPDATE no action ON DELETE cascade;`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_scheduled_publications_id_idx\` ON \`payload_locked_documents_rels\` (\`scheduled_publications_id\`);`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.run(sql`DROP INDEX \`payload_locked_documents_rels_scheduled_publications_id_idx\`;`)
  await db.run(sql`ALTER TABLE \`payload_locked_documents_rels\` DROP COLUMN \`scheduled_publications_id\`;`)
  await db.run(sql`DROP TABLE \`scheduled_publications\`;`)
  await db.run(sql`ALTER TABLE \`events\` DROP COLUMN \`published_at\`;`)
  await db.run(sql`ALTER TABLE \`_events_v\` DROP COLUMN \`version_published_at\`;`)
  await db.run(sql`ALTER TABLE \`pages\` DROP COLUMN \`published_at\`;`)
  await db.run(sql`ALTER TABLE \`_pages_v\` DROP COLUMN \`version_published_at\`;`)
}
