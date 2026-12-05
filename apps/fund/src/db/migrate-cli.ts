import { randomBytes, randomUUID } from "node:crypto";
import { config } from "dotenv";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";
import type { BlobStore } from "#src/fund/blobs/types.ts";
import { vercelBlobStore } from "#src/fund/blobs/vercel-blob-store.ts";
import { moveFileContents } from "#src/fund/files/move-file-contents.ts";
import { FUND_MIGRATIONS_FOLDER } from "./fund-migrations-folder.ts";
import { schema } from "./schema.ts";

config({ path: ".env.local", quiet: true });

/** Refuses a blob store that does not give back what was put: a migration may park data that only the store can take. */
async function checkBlobStore(blobs: BlobStore): Promise<void> {
  const pathname = `checks/migrate-${randomUUID()}`;
  const bytes = randomBytes(16);
  await blobs.put(pathname, bytes);
  try {
    const back = await blobs.get(pathname);
    if (back === null || !Buffer.from(back).equals(bytes)) {
      throw new Error("The blob store did not give back what was put.");
    }
  } finally {
    await blobs.delete([pathname]);
  }
}

/**
 * Runs the pending migrations, then moves into the blob store what they
 * parked for it. The builds of several preview deployments do
 * this to the same database at the same time: the session lock makes them run
 * one after the other, and each one reads the applied migrations only after
 * it has the lock.
 */
async function main() {
  // The lock must stay on one server session, which the pooler does not keep.
  const connectionString =
    process.env.FUND_DATABASE_URL_UNPOOLED ?? process.env.FUND_DATABASE_URL;
  if (!connectionString) throw new Error("Set FUND_DATABASE_URL.");
  const token = process.env.FUND_BLOB_READ_WRITE_TOKEN;
  if (!token) throw new Error("Set FUND_BLOB_READ_WRITE_TOKEN.");
  const blobs = vercelBlobStore(token);
  await checkBlobStore(blobs);

  const client = new Client({ connectionString });
  await client.connect();
  try {
    const db = drizzle({ client, schema });
    await db.execute(sql`select pg_advisory_lock(hashtext('fund:migrate'))`);
    await migrate(db, { migrationsFolder: FUND_MIGRATIONS_FOLDER });
    const moved = await moveFileContents(client, blobs);
    if (moved > 0) {
      console.log(`Moved ${String(moved)} file contents into the blob store.`);
    }
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
