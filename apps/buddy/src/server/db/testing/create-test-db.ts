import { makeTestDatabases } from "@tuja/server-db/testing/make-test-databases";
import { drizzle } from "drizzle-orm/pglite";
import { BUDDY_MIGRATIONS_FOLDER } from "../buddy-migrations-folder.ts";
import type { BuddyDb } from "../types.ts";

export type TestDb = BuddyDb & { close: () => Promise<void> };

export const testDatabases = makeTestDatabases({
  migrationsFolder: BUDDY_MIGRATIONS_FOLDER,
});

/** An empty, migrated, in-memory Postgres. */
export async function createTestDb(): Promise<TestDb> {
  const { client, close } = await testDatabases.open();
  return Object.assign(drizzle({ client }), { close });
}
