import { readFileSync } from "node:fs";
import { localBlobStore } from "#src/fund/blobs/local-blob-store.ts";
import { fileHistory } from "#src/fund/files/file-history.ts";
import { USER_AUTHOR } from "#src/fund/files/restore-file-version.ts";
import { writeFile } from "#src/fund/files/write-file.ts";
import { LOCAL_BLOB_DIR } from "./local-blob-dir.ts";
import { openLocalDb } from "./open-local-db.ts";

const EXISTS = "The local fund has this file already.";

/**
 * For the dev tools that play made-up days. Writes `<file>` into the local
 * fund of `pnpm dev` as the first version of `<path>`, as if the user had
 * written it. A fund's first day reads its playbook before any agent has a
 * turn, so a test fund needs the playbook before its first open. It works
 * on the local database only, and leaves a path alone when the path already
 * has a version.
 */
async function main() {
  const args = process.argv.slice(2).filter((arg) => arg !== "--");
  const path = args.at(0);
  const file = args.at(1);
  if (path === undefined || file === undefined) {
    throw new Error("Usage: tsx src/db/dev/local-file-cli.ts <path> <file>");
  }
  const content = readFileSync(file, "utf8");
  const { db, close } = await openLocalDb({
    cli: "local-file-cli",
    maxConnections: 1,
  });
  try {
    const exists = await fileHistory(db, { path }).then(
      (versions) => versions.length > 0,
      () => false,
    );
    if (exists) throw new Error(EXISTS);
    await writeFile(db, localBlobStore(LOCAL_BLOB_DIR), {
      path,
      content,
      reason: "",
      author: USER_AUTHOR,
    });
  } finally {
    await close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
