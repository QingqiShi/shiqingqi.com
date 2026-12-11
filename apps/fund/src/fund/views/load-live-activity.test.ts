import { afterEach, beforeEach, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import {
  reportRunnerEvents,
  type ReportedLine,
} from "../runner-events/report-runner-events.ts";
import { openTeamSession } from "../team-sessions/open-team-session.ts";
import { readyFund, ROSTER } from "../testing/ready-fund.ts";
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
  events: readonly [agent: string, event: string, name?: string][],
): ReportedLine[] {
  return events.map(([agent, event, name], line) => ({
    line,
    at: AT,
    agent,
    event,
    fields: name === undefined ? {} : { name },
  }));
}

it("names the agents that are in a turn in the runner process that reported last, each with the tool it called last in that turn", async () => {
  const { teamSession } = await openTeamSession(db, {
    roster: ROSTER,
    now: new Date(AT),
  });
  expect(await loadLiveActivity(db, teamSession.id)).toBeNull();

  const first = {
    processStartedAt: "2026-06-01T12:00:00.000Z",
    lines: lines([
      ["pm", "turn_start"],
      ["risk", "turn_start"],
    ]),
  };
  expect(await reportRunnerEvents(db, teamSession.id, first)).toEqual({
    kept: 2,
  });
  expect(await reportRunnerEvents(db, teamSession.id, first)).toEqual({
    kept: 0,
  });

  await reportRunnerEvents(db, teamSession.id, {
    processStartedAt: "2026-06-01T13:00:00.000Z",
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
  const activity = await loadLiveActivity(db, teamSession.id);
  expect(activity?.quietFor).toBeLessThan(60);
  expect(
    activity?.working.toSorted((a, b) => a.agent.localeCompare(b.agent)),
  ).toEqual([
    { agent: "analyst-tech", tool: "bash" },
    { agent: "pm", tool: null },
  ]);
});

it("gives each agent's latest context in the runner process that reported last", async () => {
  const { teamSession } = await openTeamSession(db, {
    roster: ROSTER,
    now: new Date(AT),
  });
  const context = (tokens: number, compactions = 0) => ({
    tokens,
    window: 400_000,
    compactAt: 367_000,
    compactions,
  });
  const reading = (
    line: number,
    agent: string,
    fields: Record<string, number>,
  ): ReportedLine => ({ line, at: AT, agent, event: "context", fields });

  await reportRunnerEvents(db, teamSession.id, {
    processStartedAt: "2026-06-01T12:00:00.000Z",
    lines: [reading(0, "risk", context(90_000))],
  });
  await reportRunnerEvents(db, teamSession.id, {
    processStartedAt: "2026-06-01T13:00:00.000Z",
    lines: [
      reading(0, "pm", context(20_000)),
      reading(1, "pm", context(350_000)),
      reading(2, "pm", context(40_000, 1)),
    ],
  });

  expect((await loadLiveActivity(db, teamSession.id))?.contexts).toEqual({
    pm: context(40_000, 1),
  });
});
