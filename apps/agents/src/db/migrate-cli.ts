import { config } from "dotenv";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";
import { AGENTS_MIGRATIONS_FOLDER } from "./agents-migrations-folder.ts";
import { schema } from "./schema.ts";

config({ path: ".env.local", quiet: true });

/**
 * Runs the pending migrations. The builds of several preview deployments can
 * run this on the same database at the same time. The session lock makes
 * them take turns, and each build reads the applied migrations only after it
 * gets the lock.
 */
async function main() {
  // One server session must hold the lock, and the pooler does not keep a session.
  const connectionString =
    process.env.AGENTS_DATABASE_URL_UNPOOLED ?? process.env.AGENTS_DATABASE_URL;
  if (!connectionString) throw new Error("Set AGENTS_DATABASE_URL.");

  const client = new Client({ connectionString });
  await client.connect();
  try {
    const db = drizzle({ client, schema });
    await db.execute(sql`select pg_advisory_lock(hashtext('agents:migrate'))`);
    await migrate(db, { migrationsFolder: AGENTS_MIGRATIONS_FOLDER });
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
