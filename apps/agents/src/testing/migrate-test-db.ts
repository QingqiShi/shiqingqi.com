import { loadMigratedDataDir } from "@tuja/server-db/testing/load-migrated-data-dir";
import { AGENTS_MIGRATIONS_FOLDER } from "../db/agents-migrations-folder.ts";

export default async function migrateTestDb() {
  await loadMigratedDataDir(AGENTS_MIGRATIONS_FOLDER);
}
