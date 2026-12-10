import {
  readCliOptions,
  readPortOption,
} from "@tuja/dev-tools/read-cli-options";
import { asc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { buddyAuthStore } from "../auth/buddy-auth-store.ts";
import { buddySessionCookie } from "../auth/buddy-session-cookie.ts";
import { accounts } from "../db/schema.ts";
import { assertLocalDatabaseUrl } from "./assert-local-database-url.ts";
import { readDevBuddyEnv } from "./read-dev-buddy-env.ts";
import { seedDevAccount } from "./seed-dev-account.ts";

/**
 * Prints a session cookie for an account in the database of `pnpm dev`, so
 * that an agent can sign in without a passkey. The account is the one that
 * `--public-id` names, or the oldest one.
 */
async function main() {
  const values = readCliOptions({
    "db-port": { type: "string" },
    "app-port": { type: "string" },
    "public-id": { type: "string" },
  });
  const appPort = readPortOption("app-port", values["app-port"]);
  const { databaseUrl } = readDevBuddyEnv(
    readPortOption("db-port", values["db-port"]),
  );
  if (databaseUrl === "") {
    throw new Error(
      "BUDDY_DATABASE_URL is empty, so `pnpm dev` runs without a database.",
    );
  }
  assertLocalDatabaseUrl(
    databaseUrl,
    "buddy:session signs in to a local database only.",
  );

  const pool = new Pool({ connectionString: databaseUrl, max: 1 });
  try {
    const db = drizzle({ client: pool });
    await seedDevAccount(db).catch((error: unknown) => {
      throw new Error(
        `No database answers at ${databaseUrl}. Start \`pnpm dev\` in apps/buddy first.`,
        { cause: error },
      );
    });
    const { account, token } = await db.transaction(async (tx) => {
      const account = (
        await tx
          .select({ id: accounts.id, publicId: accounts.publicId })
          .from(accounts)
          .where(
            values["public-id"] === undefined
              ? undefined
              : eq(accounts.publicId, values["public-id"]),
          )
          .orderBy(asc(accounts.createdAt), asc(accounts.id))
          .limit(1)
      ).at(0);
      if (account === undefined) {
        throw new Error(
          `No account has the public id ${values["public-id"] ?? ""}.`,
        );
      }
      const token = await buddyAuthStore.createSession(tx, {
        userId: account.id,
        userAgent: "buddy:session",
        now: new Date(),
        maxAgeSeconds: buddySessionCookie.maxAgeSeconds,
      });
      return { account, token };
    });
    const name = buddySessionCookie.name;
    console.log(`Session for ${account.publicId} (${account.id}).`);
    console.log(`Cookie: ${name}=${token}`);
    console.log(
      `playwright-cli cookie-set ${name} ${token} --domain=localhost --path=/ --httpOnly --sameSite=Lax`,
    );
    console.log(`Then open http://localhost:${String(appPort)}/macs`);
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
