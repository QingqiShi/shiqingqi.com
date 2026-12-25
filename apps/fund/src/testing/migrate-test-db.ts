import { loadMigratedDataDir } from "@tuja/server-db/testing/load-migrated-data-dir";
import { FUND_MIGRATIONS_FOLDER } from "../db/fund-migrations-folder.ts";

export default async function migrateTestDb() {
  await loadMigratedDataDir(FUND_MIGRATIONS_FOLDER);
}
