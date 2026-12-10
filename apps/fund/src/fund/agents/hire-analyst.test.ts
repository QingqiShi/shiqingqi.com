import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { messageLogEntries, reminders, agents } from "../fund-schema.ts";
import { addToMessageLog } from "../message-log/add-to-message-log.ts";
import { setReminder } from "../reminders/set-reminder.ts";
import { teamReminders } from "../reminders/team-reminders.ts";
import { openTeamSession } from "../team-sessions/open-team-session.ts";
import { FIRST_DAY, PM, readyFund, RISK } from "../testing/ready-fund.ts";
import { inNewYork } from "../testing/set-new-york-clock.ts";
import { dismissAnalyst, hireAnalyst } from "./hire-analyst.ts";

const NEXT_DAY = "2026-06-02";

let db: TestDb;

beforeEach(async () => {
  db = await createTestDb();
  await readyFund(db);
});

afterEach(async () => {
  await db.close();
});

const open = (date: string) =>
  openTeamSession(db, {
    roster: [PM, RISK],
    now: inNewYork(date),
  });

describe("hiring and dismissing", () => {
  it("only the portfolio manager may hire or dismiss an analyst", async () => {
    const { teamSession } = await open(FIRST_DAY);
    await expect(
      hireAnalyst(db, {
        pm: RISK,
        teamSessionId: teamSession.id,
        name: "Banks Analyst",
        brief: "Cover the banks.",
      }),
    ).rejects.toMatchObject({ code: "wrong_role" });
    const { agent } = await hireAnalyst(db, {
      pm: PM,
      teamSessionId: teamSession.id,
      name: "Banks Analyst",
      brief: "Cover the banks.",
    });
    await expect(
      dismissAnalyst(db, {
        pm: agent,
        teamSessionId: teamSession.id,
        analyst: agent.id,
        reason: "No.",
      }),
    ).rejects.toMatchObject({ code: "wrong_role" });
    expect((await open(FIRST_DAY)).team.map((agent) => agent.id)).toEqual([
      PM.id,
      RISK.id,
      agent.id,
    ]);
  });

  it("a dismissed analyst is off the next day's team, cannot be reached, and keeps everything it left", async () => {
    const { teamSession } = await open(FIRST_DAY);
    const { agent } = await hireAnalyst(db, {
      pm: PM,
      teamSessionId: teamSession.id,
      name: "Banks Analyst",
      brief: "Cover the banks.",
    });
    await addToMessageLog(db, {
      teamSessionId: teamSession.id,
      agent,
      kind: "note",
      body: "Two ideas in my folder.",
    });
    await setReminder(db, {
      agent: agent.id,
      dueOn: NEXT_DAY,
      body: "Look at the stress test results.",
      createdBy: agent.id,
      teamSessionId: teamSession.id,
    });
    await dismissAnalyst(db, {
      pm: PM,
      teamSessionId: teamSession.id,
      analyst: agent.id,
      reason: "Banks are folded into financials.",
    });
    await expect(
      addToMessageLog(db, {
        teamSessionId: teamSession.id,
        agent: PM,
        kind: "private_message",
        toAgents: [agent.id],
        body: "One more thing.",
      }),
    ).rejects.toMatchObject({ code: "agent_dismissed" });
    await expect(
      setReminder(db, {
        agent: agent.id,
        dueOn: NEXT_DAY,
        body: "Again.",
        createdBy: PM.id,
        teamSessionId: teamSession.id,
      }),
    ).rejects.toMatchObject({ code: "agent_dismissed" });

    const next = await open(NEXT_DAY);
    expect(next.team.map((agent) => agent.id)).toEqual([PM.id, RISK.id]);
    expect(next.formerAnalysts).toEqual([{ id: agent.id, name: agent.name }]);
    expect(
      (await teamReminders(db, { today: NEXT_DAY })).map((r) => r.agent),
    ).not.toContain(agent.id);

    const [row] = await db.select().from(agents).where(eq(agents.id, agent.id));
    expect(row).toMatchObject({
      name: "Banks Analyst",
      brief: "Cover the banks.",
    });
    expect(row.dismissedAt).not.toBeNull();
    expect(
      (
        await db
          .select()
          .from(messageLogEntries)
          .where(eq(messageLogEntries.teamSessionId, teamSession.id))
      )
        .filter((entry) => entry.agent !== "server")
        .map((entry) => [entry.agent, entry.kind, entry.toAgents]),
    ).toEqual([
      [PM.id, "hired", [agent.id]],
      [agent.id, "note", []],
      [PM.id, "dismissed", [agent.id]],
    ]);
    expect(
      (
        await db.select().from(reminders).where(eq(reminders.agent, agent.id))
      ).map((reminder) => reminder.status),
    ).toEqual(["pending"]);

    const again = await hireAnalyst(db, {
      pm: PM,
      teamSessionId: next.teamSession.id,
      name: "Banks Analyst",
      brief: "Cover the banks again.",
    });
    expect(again.agent.id).not.toBe(agent.id);
  });

  it("the team has six analysts at most, and dismissing one makes room", async () => {
    const { teamSession } = await open(FIRST_DAY);
    const hire = (name: string) =>
      hireAnalyst(db, {
        pm: PM,
        teamSessionId: teamSession.id,
        name,
        brief: "Cover it.",
      });
    const first = await hire("Analyst 1");
    for (const n of [2, 3, 4, 5, 6]) await hire(`Analyst ${String(n)}`);
    await expect(hire("One more")).rejects.toMatchObject({
      code: "team_full",
    });
    await dismissAnalyst(db, {
      pm: PM,
      teamSessionId: teamSession.id,
      analyst: first.agent.id,
      reason: "Making room.",
    });
    await expect(hire("One more")).resolves.toBeDefined();
  });
});
