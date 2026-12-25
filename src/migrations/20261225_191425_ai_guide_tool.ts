import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-sqlite'

/** S5.20: the checkbox for the tool `redaktionsLeitfaden`. The default switches it on for existing keys too. */

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(
    sql`ALTER TABLE \`payload_mcp_api_keys\` ADD \`payload_mcp_tool_redaktions_leitfaden\` integer DEFAULT true;`,
  )
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`payload_mcp_api_keys\` DROP COLUMN \`payload_mcp_tool_redaktions_leitfaden\`;`)
}
