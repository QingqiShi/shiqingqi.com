import { openPglite } from "@tuja/dev-tools/open-pglite";
import { servePglite } from "@tuja/dev-tools/serve-pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { localBlobStore } from "#src/fund/blobs/local-blob-store.ts";
import { moveFileContents } from "#src/fund/files/move-file-contents.ts";
import { convertOldTranscripts } from "#src/fund/transcripts/convert-old-transcripts.ts";
import { FUND_MIGRATIONS_FOLDER } from "../fund-migrations-folder.ts";
import { LOCAL_BLOB_DIR } from "./local-blob-dir.ts";

/** Without `dataDir`, the database is in memory. */
export async function startDevDb({
  port,
  dataDir,
}: {
  port: number;
  dataDir?: string;
}) {
  const client = await openPglite(dataDir);
  await migrate(drizzle({ client }), {
    migrationsFolder: FUND_MIGRATIONS_FOLDER,
  });
  const blobs = localBlobStore(LOCAL_BLOB_DIR);
  await moveFileContents(client, blobs);
  await convertOldTranscripts(blobs, {
    write: true,
    log: (line) => {
      console.log(`Fund transcripts: ${line}`);
    },
  });
  const server = await servePglite(client, { host: "127.0.0.1", port });
  return {
    close: async () => {
      await server.close();
      await client.close();
    },
  };
}
