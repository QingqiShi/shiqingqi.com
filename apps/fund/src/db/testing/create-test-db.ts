import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import {
  makeTestDatabases,
  openPglitePool,
} from "@tuja/server-db/testing/make-test-databases";
import { drizzle } from "drizzle-orm/node-postgres";
import { drizzle as drizzleOnPglite } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import type { Pool } from "pg";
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

const testDatabases = makeTestDatabases({
  migrationsFolder: FUND_MIGRATIONS_FOLDER,
  finishMigration: (client) => moveFileContents(client, null),
});

/** A new database that goes through the migrations with rows in it. */
async function openMigratedWithRows(
  before: { through: string; seed: (client: PGlite) => Promise<void> },
  blobs: BlobStore | null,
  maxConnections: number,
) {
  const client = await PGlite.create();
  await migrateThrough(client, before.through);
  await before.seed(client);
  await migrate(drizzleOnPglite({ client }), {
    migrationsFolder: FUND_MIGRATIONS_FOLDER,
  });
  await moveFileContents(client, blobs);
  const { pool, close } = await openPglitePool(client, { maxConnections });
  return {
    pool,
    close: async () => {
      await close();
      await client.close();
    },
  };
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
  const { pool, close } =
    before === undefined
      ? await testDatabases.openPool({ maxConnections })
      : await openMigratedWithRows(before, blobs, maxConnections);
  return Object.assign(drizzle({ client: pool, schema }), { pool, close });
}
