import { afterEach, beforeEach, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { appendToMessageLog } from "../message-log/append-to-message-log.ts";
import { closeTeamSession } from "../team-sessions/close-team-session.ts";
import { interruptTeamSession } from "../team-sessions/interrupt-team-session.ts";
import { openTeamSession } from "../team-sessions/open-team-session.ts";
import { PM, readyFund, RISK, ROSTER } from "../testing/ready-fund.ts";
import { loadTeamMeetingState } from "./load-team-meeting-state.ts";

let db: TestDb;

beforeEach(async () => {
  db = await createTestDb();
  await readyFund(db);
});

afterEach(async () => {
  await db.close();
});

it("shows the meeting state as the runner process left it, and counts every meeting of the team session", async () => {
  const start = () => openTeamSession(db, { roster: ROSTER });
  const { teamSession } = await start();
  const add = (agent: string, kind: string) =>
    appendToMessageLog(db, teamSession.id, { agent, kind, body: "x" });
  const meetingState = (status: "open" | "interrupted" | "closed") =>
    loadTeamMeetingState(db, { id: teamSession.id, status });

  await add(PM.id, "meeting_start");
  await add(RISK.id, "hand");
  await interruptTeamSession(db, teamSession.id, "Stopped.", {
    unsolved: [{ agentId: RISK.id, reason: "unavailable" }],
  });
  expect(await meetingState("interrupted")).toMatchObject({
    meetingState: { meeting: false, hands: [], over: "interrupted" },
    meetings: 1,
    live: null,
  });

  await start();
  await add(PM.id, "meeting_start");
  const last = await add(RISK.id, "hand");
  expect(await meetingState("open")).toMatchObject({
    meetingState: { meeting: true, hands: [RISK.id] },
    meetings: 2,
    live: { after: last.position },
  });

  await closeTeamSession(db, teamSession.id, { minutes: null });
  expect(await meetingState("closed")).toMatchObject({
    meetingState: { meeting: false, hands: [], over: "closed" },
    meetings: 2,
    live: null,
  });
});
