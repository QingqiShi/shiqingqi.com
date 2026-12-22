import { afterEach, beforeEach, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { appendToMessageLog } from "../message-log/append-to-message-log.ts";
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

it("counts the entries since the last start of a runner process", async () => {
  const start = () => openTeamSession(db, { roster: ROSTER });
  const { teamSession } = await start();
  const add = (agent: string, kind: string) =>
    appendToMessageLog(db, teamSession.id, { agent, kind, body: "x" });
  const meetingState = () => loadTeamMeetingState(db, teamSession.id);

  await add(PM.id, "meeting_start");
  await add(RISK.id, "hand");
  await interruptTeamSession(db, teamSession.id, "Stopped.", {
    unsolved: [{ agentId: RISK.id, reason: "unavailable" }],
  });
  await start();
  expect(await meetingState()).toMatchObject({
    meetingState: { meeting: false, hands: [] },
  });

  await add(PM.id, "meeting_start");
  const last = await add(RISK.id, "hand");
  expect(await meetingState()).toMatchObject({
    meetingState: { meeting: true, hands: [RISK.id] },
    after: last.position,
  });
});
