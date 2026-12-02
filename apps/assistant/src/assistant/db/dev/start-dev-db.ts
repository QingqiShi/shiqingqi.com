import path from "node:path";
import { openPglite } from "@tuja/dev-tools/open-pglite";
import { servePglite } from "@tuja/dev-tools/serve-pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { ASSISTANT_MIGRATIONS_FOLDER } from "../assistant-migrations-folder.ts";

export const DEV_DB_DIR = path.resolve(
  import.meta.dirname,
  "../../../../.assistant-db",
);

export interface DevDb {
  close: () => Promise<void>;
}

/** Without `dataDir`, the database is in memory. */
export async function startDevDb({
  port,
  dataDir,
}: {
  port: number;
  dataDir?: string;
}): Promise<DevDb> {
  const client = await openPglite(dataDir);
  await migrate(drizzle({ client }), {
    migrationsFolder: ASSISTANT_MIGRATIONS_FOLDER,
  });
  const server = await servePglite(client, { host: "127.0.0.1", port });
  return {
    close: async () => {
      await server.close();
      await client.close();
    },
  };
}
