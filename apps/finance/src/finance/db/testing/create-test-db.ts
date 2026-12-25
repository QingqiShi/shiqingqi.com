import { makeTestDatabases } from "@tuja/server-db/testing/make-test-databases";
import { drizzle } from "drizzle-orm/pglite";
import { FINANCE_MIGRATIONS_FOLDER } from "../finance-migrations-folder.ts";
import { schema } from "../schema.ts";
import type { FinanceDb } from "../types.ts";

export type TestDb = FinanceDb & { close: () => Promise<void> };

export const testDatabases = makeTestDatabases({
  migrationsFolder: FINANCE_MIGRATIONS_FOLDER,
});

/** An empty, migrated, in-memory Postgres. */
export async function createTestDb(): Promise<TestDb> {
  const { client, close } = await testDatabases.open();
  return Object.assign(drizzle({ client, schema }), { close });
}
