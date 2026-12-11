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

/** Refuses a blob store that does not return what was written to it, because a migration can leave file contents in the table `file_contents_to_move` for the blob store to take over. */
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
 * Runs the pending migrations, then moves the file contents that they left
 * in `file_contents_to_move` into the blob store.
 *
 * The builds of several preview deployments run this against the same
 * database at the same time. The session lock makes them run one after the
 * other, and each one reads the applied migrations only after it takes the
 * lock.
 */
async function main() {
  // The session lock needs a connection that stays on one server session, and the pooler does not provide one.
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
