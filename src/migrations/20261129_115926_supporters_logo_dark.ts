import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-sqlite'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`pages_blocks_supporters_supporters\` ADD \`logo_dark_id\` integer REFERENCES media(id);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_supporters_supporters_logo_dark_idx\` ON \`pages_blocks_supporters_supporters\` (\`logo_dark_id\`);`)
  await db.run(sql`ALTER TABLE \`_pages_v_blocks_supporters_supporters\` ADD \`logo_dark_id\` integer REFERENCES media(id);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_supporters_supporters_logo_dark_idx\` ON \`_pages_v_blocks_supporters_supporters\` (\`logo_dark_id\`);`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.run(sql`PRAGMA foreign_keys=OFF;`)
  await db.run(sql`CREATE TABLE \`__new_pages_blocks_supporters_supporters\` (
  	\`_order\` integer NOT NULL,
  	\`_parent_id\` text NOT NULL,
  	\`id\` text PRIMARY KEY NOT NULL,
  	\`name\` text,
  	\`url\` text,
  	\`description\` text,
  	\`logo_id\` integer,
  	\`current\` integer DEFAULT true,
  	FOREIGN KEY (\`logo_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_blocks_supporters\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`INSERT INTO \`__new_pages_blocks_supporters_supporters\`("_order", "_parent_id", "id", "name", "url", "description", "logo_id", "current") SELECT "_order", "_parent_id", "id", "name", "url", "description", "logo_id", "current" FROM \`pages_blocks_supporters_supporters\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_supporters_supporters\`;`)
  await db.run(sql`ALTER TABLE \`__new_pages_blocks_supporters_supporters\` RENAME TO \`pages_blocks_supporters_supporters\`;`)
  await db.run(sql`PRAGMA foreign_keys=ON;`)
  await db.run(sql`CREATE INDEX \`pages_blocks_supporters_supporters_order_idx\` ON \`pages_blocks_supporters_supporters\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_supporters_supporters_parent_id_idx\` ON \`pages_blocks_supporters_supporters\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_supporters_supporters_logo_idx\` ON \`pages_blocks_supporters_supporters\` (\`logo_id\`);`)
  await db.run(sql`CREATE TABLE \`__new__pages_v_blocks_supporters_supporters\` (
  	\`_order\` integer NOT NULL,
  	\`_parent_id\` integer NOT NULL,
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`name\` text,
  	\`url\` text,
  	\`description\` text,
  	\`logo_id\` integer,
  	\`current\` integer DEFAULT true,
  	\`_uuid\` text,
  	FOREIGN KEY (\`logo_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_blocks_supporters\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`INSERT INTO \`__new__pages_v_blocks_supporters_supporters\`("_order", "_parent_id", "id", "name", "url", "description", "logo_id", "current", "_uuid") SELECT "_order", "_parent_id", "id", "name", "url", "description", "logo_id", "current", "_uuid" FROM \`_pages_v_blocks_supporters_supporters\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_supporters_supporters\`;`)
  await db.run(sql`ALTER TABLE \`__new__pages_v_blocks_supporters_supporters\` RENAME TO \`_pages_v_blocks_supporters_supporters\`;`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_supporters_supporters_order_idx\` ON \`_pages_v_blocks_supporters_supporters\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_supporters_supporters_parent_id_idx\` ON \`_pages_v_blocks_supporters_supporters\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_supporters_supporters_logo_idx\` ON \`_pages_v_blocks_supporters_supporters\` (\`logo_id\`);`)
}
