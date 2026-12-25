import { loadMigratedDataDir } from "@tuja/server-db/testing/load-migrated-data-dir";
import { BUDDY_MIGRATIONS_FOLDER } from "../server/db/buddy-migrations-folder.ts";

export default async function migrateTestDb() {
  await loadMigratedDataDir(BUDDY_MIGRATIONS_FOLDER);
}
