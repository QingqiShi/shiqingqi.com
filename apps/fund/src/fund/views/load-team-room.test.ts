import { afterEach, beforeEach, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { closeMeeting } from "../meetings/close-meeting.ts";
import { interruptMeeting } from "../meetings/interrupt-meeting.ts";
import { openMeeting } from "../meetings/open-meeting.ts";
import { appendToRecord } from "../record/append-to-record.ts";
import { PM, readyFund, RISK, ROSTER } from "../testing/ready-fund.ts";
import { loadTeamRoom } from "./load-team-room.ts";

let db: TestDb;

beforeEach(async () => {
  db = await createTestDb();
  await readyFund(db);
});

afterEach(async () => {
  await db.close();
});

it("shows the room as the run left it, with every meeting of the session counted", async () => {
  const start = () => openMeeting(db, { roster: ROSTER });
  const { meeting } = await start();
  const add = (seat: string, kind: string) =>
    appendToRecord(db, meeting.id, { seat, kind, body: "x" });
  const room = (status: "open" | "interrupted" | "closed") =>
    loadTeamRoom(db, { id: meeting.id, status });

  await add(PM.id, "meeting_start");
  await add(RISK.id, "hand");
  await interruptMeeting(db, meeting.id, "Stopped.", {
    unsolved: [{ seatId: RISK.id, reason: "down" }],
  });
  expect(await room("interrupted")).toMatchObject({
    room: { meeting: false, hands: [], over: "interrupted" },
    meetings: 1,
    live: null,
  });

  await start();
  await add(PM.id, "meeting_start");
  const last = await add(RISK.id, "hand");
  expect(await room("open")).toMatchObject({
    room: { meeting: true, hands: [RISK.id] },
    meetings: 2,
    live: { after: last.position },
  });

  await closeMeeting(db, meeting.id, { minutes: null });
  expect(await room("closed")).toMatchObject({
    room: { meeting: false, hands: [], over: "closed" },
    meetings: 2,
    live: null,
  });
});
