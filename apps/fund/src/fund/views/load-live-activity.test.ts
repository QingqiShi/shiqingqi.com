import { afterEach, beforeEach, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { openMeeting } from "../meetings/open-meeting.ts";
import { readyFund, ROSTER } from "../testing/ready-fund.ts";
import {
  reportTimeline,
  type ReportedLine,
} from "../timeline/report-timeline.ts";
import { loadLiveActivity } from "./load-live-activity.ts";

let db: TestDb;
const AT = "2026-06-01T12:00:00.000Z";

beforeEach(async () => {
  db = await createTestDb();
  await readyFund(db);
});

afterEach(async () => {
  await db.close();
});

function lines(
  events: readonly [seat: string, event: string, name?: string][],
): ReportedLine[] {
  return events.map(([seat, event, name], line) => ({
    line,
    at: AT,
    seat,
    event,
    fields: name === undefined ? {} : { name },
  }));
}

it("names the seats in a turn in the run that reported last, each with the tool it called last in that turn", async () => {
  const { meeting } = await openMeeting(db, {
    roster: ROSTER,
    now: new Date(AT),
  });
  expect(await loadLiveActivity(db, meeting.id)).toBeNull();

  const first = {
    run: "2026-06-01T12:00:00.000Z",
    lines: lines([
      ["pm", "turn_start"],
      ["risk", "turn_start"],
    ]),
  };
  expect(await reportTimeline(db, meeting.id, first)).toEqual({ kept: 2 });
  expect(await reportTimeline(db, meeting.id, first)).toEqual({ kept: 0 });

  await reportTimeline(db, meeting.id, {
    run: "2026-06-01T13:00:00.000Z",
    lines: lines([
      ["pm", "turn_start"],
      ["pm", "tool", "get_data"],
      ["pm", "turn_end"],
      ["analyst-tech", "turn_start"],
      ["analyst-tech", "tool", "get_data"],
      ["analyst-tech", "tool", "bash"],
      ["pm", "turn_start"],
    ]),
  });
  const activity = await loadLiveActivity(db, meeting.id);
  expect(activity?.quietFor).toBeLessThan(60);
  expect(
    activity?.working.toSorted((a, b) => a.seat.localeCompare(b.seat)),
  ).toEqual([
    { seat: "analyst-tech", tool: "bash" },
    { seat: "pm", tool: null },
  ]);
});
