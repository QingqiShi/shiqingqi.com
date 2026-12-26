import path from "node:path";

/** The folder of the local PGlite database that `pnpm dev` serves. */
export const LOCAL_DB_DIR = path.resolve(
  import.meta.dirname,
  "../../../.agents-db",
);
