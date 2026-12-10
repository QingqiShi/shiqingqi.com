import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { servePglite } from "@tuja/dev-tools/serve-pglite";
import { drizzle } from "drizzle-orm/node-postgres";
import { drizzle as drizzleOnPglite } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { Pool } from "pg";
import type { BlobStore } from "#src/fund/blobs/types.ts";
import { moveFileContents } from "#src/fund/files/move-file-contents.ts";
import { FUND_MIGRATIONS_FOLDER } from "../fund-migrations-folder.ts";
import { schema } from "../schema.ts";
import type { FundDb } from "../types.ts";

export type TestDb = FundDb & {
  /** The connection pool, for a test that counts connections. */
  pool: Pool;
  close: () => Promise<void>;
};

/** Applies the migrations up to and including the one tagged `through`. */
async function migrateThrough(client: PGlite, through: string): Promise<void> {
  const folder = await mkdtemp(path.join(tmpdir(), "fund-migrations-"));
  try {
    const journal = JSON.parse(
      await readFile(
        path.join(FUND_MIGRATIONS_FOLDER, "meta", "_journal.json"),
        "utf8",
      ),
    ) as { entries: { tag: string }[] };
    const last = journal.entries.findIndex((entry) => entry.tag === through);
    if (last === -1) throw new Error(`No migration is tagged ${through}.`);
    const entries = journal.entries.slice(0, last + 1);
    await mkdir(path.join(folder, "meta"));
    await writeFile(
      path.join(folder, "meta", "_journal.json"),
      JSON.stringify({ ...journal, entries }),
    );
    for (const { tag } of entries) {
      await cp(
        path.join(FUND_MIGRATIONS_FOLDER, `${tag}.sql`),
        path.join(folder, `${tag}.sql`),
      );
    }
    await migrate(drizzleOnPglite({ client }), { migrationsFolder: folder });
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

/**
 * An empty, migrated, in-memory Postgres behind a `pg` Pool, the driver that
 * production uses, so that `runTransaction` runs as it does in a request.
 * With `before`, it applies the migrations through `before.through`, runs
 * `before.seed` on that schema, and then applies the rest. It moves into
 * `blobs` the file contents that the migrations left in
 * `file_contents_to_move`, as a build does.
 */
export async function createTestDb({
  maxConnections = 5,
  before,
  blobs = null,
}: {
  maxConnections?: number;
  before?: { through: string; seed: (client: PGlite) => Promise<void> };
  blobs?: BlobStore | null;
} = {}): Promise<TestDb> {
  const client = await PGlite.create();
  if (before !== undefined) {
    await migrateThrough(client, before.through);
    await before.seed(client);
  }
  await migrate(drizzleOnPglite({ client }), {
    migrationsFolder: FUND_MIGRATIONS_FOLDER,
  });
  await moveFileContents(client, blobs);
  const server = await servePglite(client, { host: "127.0.0.1", port: 0 });
  const pool = new Pool({
    connectionString: `postgres://postgres@127.0.0.1:${String(server.port)}/postgres`,
    max: maxConnections,
    connectionTimeoutMillis: 5000,
  });
  let isClosed = false;
  return Object.assign(drizzle({ client: pool, schema }), {
    pool,
    close: async () => {
      if (isClosed) return;
      isClosed = true;
      await pool.end();
      await server.close();
      await client.close();
    },
  });
}
