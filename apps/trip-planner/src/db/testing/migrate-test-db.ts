import { loadMigratedDataDir } from "@tuja/server-db/testing/load-migrated-data-dir";
import { TRIPS_MIGRATIONS_FOLDER } from "../trips-migrations-folder.ts";

export default async function migrateTestDb() {
  await loadMigratedDataDir(TRIPS_MIGRATIONS_FOLDER);
}
