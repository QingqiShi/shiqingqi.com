import { makeTestDatabases } from "@tuja/server-db/testing/make-test-databases";
import { drizzle } from "drizzle-orm/node-postgres";
import type { Pool } from "pg";
import { ASSISTANT_MIGRATIONS_FOLDER } from "../assistant-migrations-folder.ts";
import { schema } from "../schema.ts";
import type { AssistantDb } from "../types.ts";

export type TestDb = AssistantDb & {
  /** The connection pool, for a test that counts connections. */
  pool: Pool;
  close: () => Promise<void>;
};

export const testDatabases = makeTestDatabases({
  migrationsFolder: ASSISTANT_MIGRATIONS_FOLDER,
});

/**
 * An empty, migrated, in-memory Postgres behind a `pg` Pool, the driver that
 * production uses.
 */
export async function createTestDb({
  maxConnections = 5,
}: { maxConnections?: number } = {}): Promise<TestDb> {
  const { pool, close } = await testDatabases.openPool({ maxConnections });
  return Object.assign(drizzle({ client: pool, schema }), { pool, close });
}
