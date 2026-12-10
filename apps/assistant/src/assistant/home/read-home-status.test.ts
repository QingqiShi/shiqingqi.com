import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  agentRuns,
  morningReports,
  userSettings,
} from "#src/assistant/db/schema.ts";
import { scopeTo } from "#src/assistant/db/scope-to.ts";
import {
  createTestDb,
  type TestDb,
} from "#src/assistant/db/testing/create-test-db.ts";
import {
  insertAccount,
  insertUser,
} from "#src/assistant/mail/testing/insert-account.ts";
import { chooseHomeView } from "./choose-home-view.ts";
import { readHomeStatus } from "./read-home-status.ts";

const NOW = new Date("2026-11-02T10:07:00Z");

let db: TestDb;
let userId: string;
let stranger: string;

beforeEach(async () => {
  db = await createTestDb();
  userId = await insertUser(db);
  stranger = await insertUser(db);
});

afterEach(async () => {
  await db.close();
});

function insertRun(
  userId: string,
  task: "organise" | "report",
  secondsAgo: number,
) {
  return db.insert(agentRuns).values({
    userId,
    task,
    modelId: "test",
    startedAt: new Date(NOW.getTime() - secondsAgo * 1000),
    progress: { inFlight: [{ kind: "list_folders" }], recent: [] },
  });
}

function insertReport(userId: string, localDate: string, seenAt: Date | null) {
  return db.insert(morningReports).values({
    userId,
    localDate,
    seenAt,
    builtAt: NOW,
    content: {
      version: 2,
      mailDate: localDate,
      status: "failed",
      headline: null,
      needsAction: [],
      worthKnowing: [],
      rest: null,
      agenda: null,
      mailCount: 0,
      ranOutOfTime: false,
      unreadMailAccounts: [],
      doneTodos: [],
    },
  });
}

const statusOf = (userId: string) => readHomeStatus(scopeTo(db, userId), NOW);

describe("readHomeStatus", () => {
  it("never gives another user's run, report or schedule", async () => {
    await insertRun(stranger, "organise", 10);
    await insertReport(stranger, "2026-11-02", null);
    await insertAccount(db, stranger);
    await db
      .insert(userSettings)
      .values({ userId: stranger, organiseEnabled: true });

    expect(await statusOf(userId)).toEqual({
      serverNow: NOW.toISOString(),
      run: null,
      nextOrganiseAt: null,
      unseenReportDate: null,
      localDate: "2026-11-02",
    });
  });

  it("gives the date in the user's time zone", async () => {
    await db
      .insert(userSettings)
      .values({ userId, timeZone: "Pacific/Kiritimati" });
    expect((await statusOf(userId)).localDate).toBe("2026-11-03");
  });

  it("gives the newest run that can still be alive", async () => {
    await insertRun(userId, "organise", 400);
    await insertRun(userId, "report", 900);
    expect((await statusOf(userId)).run).toBeNull();

    await insertRun(userId, "report", 400);
    expect((await statusOf(userId)).run).toMatchObject({
      task: "report",
      progress: { inFlight: [{ kind: "list_folders" }], recent: [] },
    });
  });

  it("gives the next organise run only when one will come", async () => {
    await db.insert(userSettings).values({ userId, organiseEnabled: true });
    expect((await statusOf(userId)).nextOrganiseAt).toBeNull();

    await insertAccount(db, userId);
    expect((await statusOf(userId)).nextOrganiseAt).toBe(
      "2026-11-02T10:30:00.000Z",
    );
  });

  it("chooses the report only while the newest one is unseen", async () => {
    expect(chooseHomeView(await statusOf(userId))).toBe("today");

    await insertReport(userId, "2026-11-01", null);
    const unseen = await statusOf(userId);
    expect(unseen.unseenReportDate).toBe("2026-11-01");
    expect(chooseHomeView(unseen)).toBe("report");

    await insertReport(userId, "2026-11-02", NOW);
    const seen = await statusOf(userId);
    expect(seen.unseenReportDate).toBeNull();
    expect(chooseHomeView(seen)).toBe("today");
  });
});
