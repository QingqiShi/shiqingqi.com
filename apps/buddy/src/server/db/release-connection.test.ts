import { poolOn, watchPool } from "@tuja/server-db/testing/watch-pool";
import { drizzle } from "drizzle-orm/node-postgres";
import { afterAll, beforeAll, expect, it } from "vitest";
import { resolveSession } from "../auth/resolve-session.ts";
import { asArchive } from "./as-archive.ts";
import { asViewer } from "./as-viewer.ts";
import { accounts } from "./schema.ts";
import { testDatabases } from "./testing/create-test-db.ts";
import type { BuddyDb } from "./types.ts";

let database: Awaited<ReturnType<typeof testDatabases.open>>;
let served: Awaited<ReturnType<typeof poolOn>>;
let watched: ReturnType<typeof watchPool>;
let db: BuddyDb;

beforeAll(async () => {
  database = await testDatabases.open();
  served = await poolOn(database.client);
  watched = watchPool(served.pool);
  db = drizzle({ client: served.pool });
});

afterAll(async () => {
  await served.close();
  await database.close();
});

// A regression test: drizzle's transaction kept the connection when BEGIN
// failed, and a few such failures left no connection for any request.
it.each([
  {
    name: "asViewer",
    read: () =>
      asViewer(db, null, (tx) =>
        tx.select({ publicId: accounts.publicId }).from(accounts),
      ),
    expected: [],
  },
  {
    name: "asArchive",
    read: () =>
      asArchive(db, (tx) => tx.select({ id: accounts.id }).from(accounts)),
    expected: [],
  },
  {
    name: "resolveSession",
    read: () =>
      resolveSession(db, "no-such-token", {
        now: new Date(),
        allowRefresh: false,
      }),
    expected: null,
  },
])(
  "$name gives the connection back when BEGIN fails",
  async ({ read, expected }) => {
    watched.failNext(["begin"]);
    await expect(read()).rejects.toThrow();
    expect(served.pool.totalCount).toBe(0);
    expect(await read()).toEqual(expected);
  },
);
