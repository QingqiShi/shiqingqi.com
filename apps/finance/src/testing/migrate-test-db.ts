import { loadMigratedDataDir } from "@tuja/server-db/testing/load-migrated-data-dir";
import { FINANCE_MIGRATIONS_FOLDER } from "../finance/db/finance-migrations-folder.ts";

export default async function migrateTestDb() {
  await loadMigratedDataDir(FINANCE_MIGRATIONS_FOLDER);
}
