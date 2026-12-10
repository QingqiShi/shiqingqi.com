import path from "node:path";
import { runWithLocalDb } from "@tuja/dev-tools/run-with-local-db";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { schema } from "../schema.ts";
import { LOCAL_BLOB_DIR } from "./local-blob-dir.ts";
import { LOCAL_DB_DIR } from "./local-db-dir.ts";
import { localRunnerSecret } from "./local-runner-secret.ts";
import { DEV_USER_EMAIL, seedDevUser } from "./seed-dev-user.ts";
import { startDevDb } from "./start-dev-db.ts";

const APP_DIR = path.resolve(import.meta.dirname, "../../..");

async function seed(connectionString: string) {
  const pool = new Pool({ connectionString, max: 1 });
  try {
    if (await seedDevUser(drizzle({ client: pool, schema }))) {
      console.log(`Fund: seeded the dev user ${DEV_USER_EMAIL}.`);
    }
    console.log(
      "Fund: sign in with `pnpm --filter fund fund:session`, then open http://localhost (not a LAN host).",
    );
  } finally {
    await pool.end();
  }
}

runWithLocalDb({
  label: "Fund",
  appDir: APP_DIR,
  urlName: "FUND_DATABASE_URL",
  start: startDevDb,
  dataDir: LOCAL_DB_DIR,
  seed,
  localEnv: {
    // Not a secret: it signs cookies only on this machine.
    FUND_AUTH_SECRET: "local-fund-auth-secret-for-dev-only",
    FUND_RUNNER_SECRET: localRunnerSecret().secret,
    // Only a server that uses the local database reads its scenario.
    FUND_LOCAL_DB_DIR: LOCAL_DB_DIR,
    // The blobs that the local database's versions name, whatever store the env files give.
    FUND_LOCAL_BLOB_DIR: LOCAL_BLOB_DIR,
  },
}).catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
