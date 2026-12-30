import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { messageLogEntries, teamSessions } from "../fund-schema.ts";
import { claimStartRequest, requestStart } from "./request-start.ts";

let db: TestDb;

beforeEach(async () => {
  db = await createTestDb();
});

afterEach(async () => {
  await db.close();
});

const at = (minutes: number) =>
  new Date(Date.UTC(2026, 11, 10, 15, minutes, 0));

describe("a start request", () => {
  it("is claimed by only one of several polls", async () => {
    const request = await requestStart(db, { now: at(0) });
    const claims = await Promise.all(
      [1, 2, 3].map(() => claimStartRequest(db, { now: at(1) })),
    );
    expect(claims.filter((claim) => claim !== null)).toEqual([request]);
    expect(await claimStartRequest(db, { now: at(2) })).toBeNull();
  });

  it("is never claimed once 15 minutes have passed", async () => {
    await requestStart(db, { now: at(0) });
    expect(await claimStartRequest(db, { now: at(15) })).toBeNull();
  });

  it("is not claimed once a team session resumed after it", async () => {
    const [session] = await db
      .insert(teamSessions)
      .values({ date: "2026-12-10", status: "interrupted", openedAt: at(-60) })
      .returning({ id: teamSessions.id });
    await requestStart(db, { now: at(0) });
    await db.insert(messageLogEntries).values({
      teamSessionId: session.id,
      position: 0,
      agent: "server",
      kind: "resumed",
      body: "",
      createdAt: at(1),
    });
    expect(await claimStartRequest(db, { now: at(2) })).toBeNull();
  });
});
