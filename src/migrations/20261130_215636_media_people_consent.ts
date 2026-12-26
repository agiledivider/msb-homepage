import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-sqlite'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`media\` ADD \`people\` text;`)
  // S1.10: images uploaded before the rule have no answer yet; mark them open so
  // the media list shows what editors still need to check. PDFs and SVGs stay empty.
  await db.run(sql`UPDATE \`media\` SET \`people\` = 'open' WHERE \`mime_type\` LIKE 'image/%' AND \`mime_type\` <> 'image/svg+xml';`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`media\` DROP COLUMN \`people\`;`)
}
