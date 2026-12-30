import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { previousSessionBegan } from "../book/get-status.ts";
import { handleRunnerRequest } from "../runner/handle-runner-request.ts";
import { RUNNER_HEADERS } from "../runner/runner-headers.ts";
import { closeTeamSession } from "../team-sessions/close-team-session.ts";
import { interruptTeamSession } from "../team-sessions/interrupt-team-session.ts";
import { openTeamSession } from "../team-sessions/open-team-session.ts";
import { fakeMarketProvider } from "../testing/fake-market-provider.ts";
import { ROSTER } from "../testing/ready-fund.ts";
import { handleStartPoll } from "./handle-start-poll.ts";
import {
  cancelPlannedStart,
  planStart,
  plannedSinceLastStart,
  plannedStartsInvestorCancelled,
} from "./plan-start.ts";
import { requestStart, type StartRequest } from "./request-start.ts";
import {
  readNextPlanned,
  type NextPlannedStart,
  type WaitingStarts,
} from "./waiting-starts.ts";

const SECRET = "s3cret";

/** An hour of the made-up day, 10 December 2026, in UTC. */
const at = (hours: number, minutes = 0) =>
  new Date(Date.UTC(2026, 11, 10, hours, minutes));

let db: TestDb;
let teamSessionId: string;
let redis: { requestId: string | null; next: string | null; isDown: boolean };

const copy: WaitingStarts = {
  read: () =>
    Promise.resolve({
      requestId: redis.requestId,
      nextPlanned: readNextPlanned(redis.next),
    }),
  saveRequest: ({ id }: StartRequest) => {
    redis.requestId = id;
    return Promise.resolve();
  },
  clearRequest: () => {
    redis.requestId = null;
    return Promise.resolve();
  },
  saveNextPlanned: (next) => {
    if (redis.isDown) return Promise.reject(new Error("Redis is down."));
    redis.next = next?.toISOString() ?? "none";
    return Promise.resolve();
  },
};

const nextInRedis = (): NextPlannedStart => readNextPlanned(redis.next);

async function poll(now: Date, database: () => TestDb = () => db) {
  const answer = await handleStartPoll(
    new Request("http://localhost/api/runner/start", {
      method: "POST",
      headers: { Authorization: `Bearer ${SECRET}` },
    }),
    {
      secret: SECRET,
      waitingStarts: () => copy,
      db: database,
      now: () => now,
    },
  );
  return answer.text();
}

const pollWithoutDatabase = (now: Date) =>
  poll(now, () => {
    throw new Error("The poll read the database.");
  });

const plan = (startAt: Date, reason = "[made-up] ACME reports.") =>
  planStart(db, { startAt, reason, teamSessionId, copy, now: at(9) });

async function runSession(now: Date): Promise<string> {
  const { teamSession } = await openTeamSession(db, { roster: ROSTER, now });
  await closeTeamSession(db, teamSession.id, {
    usage: null,
    now: new Date(now.getTime() + 60_000),
  });
  return teamSession.id;
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: at(8) });
  db = await createTestDb();
  redis = { requestId: null, next: "none", isDown: false };
  teamSessionId = await runSession(at(8));
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await db.close();
});

describe("the poll with planned starts", () => {
  it("reads no database while nothing is due", async () => {
    expect(await pollWithoutDatabase(at(9))).toBe("wait");
    await plan(at(14, 5));
    expect(await pollWithoutDatabase(at(14, 4))).toBe("wait");
  });

  it("starts the team once at the planned time, and then waits for the next one", async () => {
    await plan(at(18));
    await plan(at(14, 5));
    expect(await poll(at(14, 5))).toBe("start");
    expect(nextInRedis()).toEqual(at(18));
    expect(await pollWithoutDatabase(at(14, 6))).toBe("wait");
    expect(await poll(at(18))).toBe("start");
    expect(nextInRedis()).toBe("none");
  });

  it("starts the team once for two planned starts and a request that wait together", async () => {
    await plan(at(14));
    await plan(at(14, 1));
    await copy.saveRequest(await requestStart(db, { now: at(14) }));
    expect(await poll(at(14, 2))).toBe("start");
    expect(await pollWithoutDatabase(at(14, 3))).toBe("wait");
  });

  it("starts the team up to two hours late, and never after that", async () => {
    await plan(at(10));
    expect(await poll(at(11, 59))).toBe("start");
    await plan(at(14));
    await plan(at(20));
    expect(await poll(at(16))).toBe("wait");
    expect(nextInRedis()).toEqual(at(20));
    expect(await pollWithoutDatabase(at(16, 1))).toBe("wait");
  });

  it("does not start the team for a cancelled planned start", async () => {
    const { id } = await plan(at(14));
    expect(
      await cancelPlannedStart(db, { id, by: "investor", now: at(10) }),
    ).not.toBeNull();
    expect(await poll(at(14))).toBe("wait");
    expect(nextInRedis()).toBe("none");
  });

  it("does not start the team for a planned start that a session has answered", async () => {
    await plan(at(14));
    await runSession(at(14));
    expect(await poll(at(14, 5))).toBe("wait");
    expect(nextInRedis()).toBe("none");
  });

  it("still starts the team when Redis lost the time of a planned start", async () => {
    await plan(at(14));
    redis.next = null;
    expect(await poll(at(10))).toBe("wait");
    expect(await pollWithoutDatabase(at(10, 1))).toBe("wait");
    expect(await poll(at(14))).toBe("start");
  });

  it("starts the team when Redis fails after the claim, and reads the database only until Redis works again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await plan(at(14));
    redis.isDown = true;
    expect(await poll(at(14))).toBe("start");
    redis.isDown = false;
    expect(await poll(at(14, 1))).toBe("wait");
    expect(await pollWithoutDatabase(at(14, 2))).toBe("wait");
  });
});

describe("the portfolio manager's tools", () => {
  const call = async (tool: string, body: object) => {
    const response = await handleRunnerRequest(
      new Request(`http://localhost/api/runner/${tool}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${SECRET}`,
          [RUNNER_HEADERS.agent]: "pm",
          [RUNNER_HEADERS.teamSession]: teamSessionId,
          [RUNNER_HEADERS.request]: crypto.randomUUID(),
        },
        body: JSON.stringify(body),
      }),
      tool,
      {
        secret: SECRET,
        db: () => db,
        provider: fakeMarketProvider,
        waitingStarts: () => copy,
        now: () => at(9),
      },
    );
    return {
      status: response.status,
      body: (await response.json()) as unknown,
    };
  };
  const planned = async () =>
    z
      .object({ plannedSessions: z.array(z.object({ id: z.string() })) })
      .parse((await call("get_status", {})).body).plannedSessions;
  const input = {
    startAt: "2026-12-10T14:05:00-05:00",
    reason: "[made-up] ACME reports at 14:00.",
  };

  it("plan a session, show it with its id and cancel it", async () => {
    expect((await call("plan_session", input)).status).toBe(200);
    expect(nextInRedis()).toEqual(at(19, 5));
    const [{ id }] = await planned();
    expect((await call("cancel_planned_session", { id })).status).toBe(200);
    expect(await planned()).toEqual([]);
    expect((await call("cancel_planned_session", { id })).status).toBe(404);
  });

  it("do not plan a session for a time that has passed", async () => {
    const past = { ...input, startAt: "2026-12-10T04:00:00-05:00" };
    expect((await call("plan_session", past)).status).toBe(400);
  });

  it("plan nothing when Redis fails, with an answer that does not end the session", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    redis.isDown = true;
    expect((await call("plan_session", input)).status).toBe(409);
    expect(await planned()).toEqual([]);
  });
});

describe("the planned sessions that a session is told of", () => {
  const toldTo = async (id: string, now: Date) =>
    (await plannedSinceLastStart(db, { teamSessionId: id, now })).map(
      ({ reason }) => reason,
    );

  it("are those whose time came since the last start, also when no one started them", async () => {
    await plan(at(12), "missed");
    await plan(at(15), "now");
    await plan(at(20), "later");
    const second = await runSession(at(15));
    expect(await toldTo(second, at(15))).toEqual(["missed", "now"]);
    const third = await runSession(at(17));
    expect(await toldTo(third, at(17))).toEqual([]);
  });

  it("leave out one for which an earlier session resumed", async () => {
    const { teamSession } = await openTeamSession(db, {
      roster: ROSTER,
      now: at(10),
    });
    await plan(at(12));
    await interruptTeamSession(db, teamSession.id, "[made-up] It stopped.", {
      now: at(11),
    });
    vi.setSystemTime(at(12));
    await openTeamSession(db, { roster: ROSTER, now: at(12) });
    expect(await toldTo(teamSession.id, at(12))).toHaveLength(1);
    await closeTeamSession(db, teamSession.id, { usage: null, now: at(13) });
    const next = await runSession(at(16));
    expect(await toldTo(next, at(16))).toEqual([]);
  });

  it("name each one that the investor cancelled, also during a session, to the next session only", async () => {
    const cancelledFor = async (id: string) =>
      (
        await plannedStartsInvestorCancelled(
          db,
          await previousSessionBegan(db, id),
        )
      ).map(({ reason }) => reason);
    const { teamSession } = await openTeamSession(db, {
      roster: ROSTER,
      now: at(10),
    });
    const byInvestor = await plan(at(18), "cancelled by the investor");
    const byManager = await plan(at(19), "cancelled by the manager");
    await cancelPlannedStart(db, {
      id: byInvestor.id,
      by: "investor",
      now: at(10, 5),
    });
    await cancelPlannedStart(db, {
      id: byManager.id,
      by: "pm",
      now: at(10, 6),
    });
    await closeTeamSession(db, teamSession.id, { usage: null, now: at(11) });
    const next = await runSession(at(12));
    expect(await cancelledFor(next)).toEqual(["cancelled by the investor"]);
    expect(await cancelledFor(await runSession(at(13)))).toEqual([]);
  });
});
