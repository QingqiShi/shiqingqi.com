import { loadMigratedDataDir } from "../finance/db/testing/load-migrated-data-dir.ts";

/**
 * Migrates the test database once, before the test workers start. Otherwise
 * each worker that finds no cached database migrates its own, all at the same
 * time.
 */
export default async function migrateTestDb() {
  await loadMigratedDataDir();
}
