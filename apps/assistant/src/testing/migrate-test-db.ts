import { loadMigratedDataDir } from "@tuja/server-db/testing/load-migrated-data-dir";
import { ASSISTANT_MIGRATIONS_FOLDER } from "../assistant/db/assistant-migrations-folder.ts";

export default async function migrateTestDb() {
  await loadMigratedDataDir(ASSISTANT_MIGRATIONS_FOLDER);
}
