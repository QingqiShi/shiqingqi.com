import { makeTestDatabases } from "@tuja/server-db/testing/make-test-databases";
import { drizzle } from "drizzle-orm/node-postgres";
import { AGENTS_MIGRATIONS_FOLDER } from "../agents-migrations-folder.ts";
import { schema } from "../schema.ts";
import type { AgentsDb } from "../types.ts";

export type TestDb = AgentsDb & { close: () => Promise<void> };

const testDatabases = makeTestDatabases({
  migrationsFolder: AGENTS_MIGRATIONS_FOLDER,
});

/**
 * An empty, migrated, in-memory Postgres behind a `pg` Pool, the driver that
 * production uses, so that `runTransaction` runs as it does in a request.
 */
export async function createTestDb(): Promise<TestDb> {
  const { pool, close } = await testDatabases.openPool({ maxConnections: 5 });
  return Object.assign(drizzle({ client: pool, schema }), { close });
}
