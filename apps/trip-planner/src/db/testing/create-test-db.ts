import { makeTestDatabases } from "@tuja/server-db/testing/make-test-databases";
import { drizzle } from "drizzle-orm/pglite";
import { schema } from "../schema.ts";
import { TRIPS_MIGRATIONS_FOLDER } from "../trips-migrations-folder.ts";
import type { TripsDb } from "../types.ts";

export type TestDb = TripsDb & { close: () => Promise<void> };

export const testDatabases = makeTestDatabases({
  migrationsFolder: TRIPS_MIGRATIONS_FOLDER,
});

/** An empty, migrated, in-memory Postgres. */
export async function createTestDb(): Promise<TestDb> {
  const { client, close } = await testDatabases.open();
  return Object.assign(drizzle({ client, schema }), { close });
}
