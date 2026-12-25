import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-sqlite'

/** S2.15: the result of the nightly check with Kanidm, and since when an account's access has ended. */

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(sql`CREATE TABLE \`kanidm_check\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`last_ok_at\` text,
  	\`failing_since\` text,
  	\`failure\` text,
  	\`failure_detail\` text,
  	\`updated_at\` text,
  	\`created_at\` text
  );
  `)
  await db.run(sql`ALTER TABLE \`users\` ADD \`kanidm_access_ended_at\` text;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.run(sql`DROP TABLE \`kanidm_check\`;`)
  await db.run(sql`ALTER TABLE \`users\` DROP COLUMN \`kanidm_access_ended_at\`;`)
}
