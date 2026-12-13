import { describe, expect, it } from "vitest";
import { bySubagent } from "./caller-of.ts";
import { DeliveryFile } from "./delivery-file.ts";
import { pmUnavailableNote } from "./finish-day.ts";
import { LogsFolder } from "./logs-folder.ts";
import {
  finishDay,
  interruptTeamSession,
  PmUnavailableError,
} from "./run-team-session.ts";
import { SUBAGENT_DENIED } from "./subagents.ts";
import type { Team } from "./team.ts";
import { DATE, TEAM_SESSION } from "./testing/fake-server.ts";
import {
  clearPrompts,
  folders,
  openTeam,
  server,
  pm,
  promptsOf,
  roster,
  freshTeamEachTest,
} from "./testing/open-team.ts";
import { UsageReport } from "./usage-report.ts";
import { RETRY_LINE, AgentSessionFailure } from "./with-retries.ts";

freshTeamEachTest();

const startedSaved = () => new DeliveryFile(folders, DATE, TEAM_SESSION).load();

/** The end of the team session, with the minutes file that `minutes` gives, by default none. */
const finish = (
  team: Team,
  minutes: () => string | undefined = () => undefined,
) =>
  finishDay(
    {
      agents: team,
      server,
      folders,
      roster,
      usage: new UsageReport(),
      log: () => {},
      readMinutes: () => Promise.resolve(minutes()),
    },
    DATE,
  );

const ORDER = {
  symbol: "ACME",
  side: "buy",
  quantity: 3,
  limitPrice: 21,
  validUntil: DATE,
  unfilledPlan: "",
  rationale: "",
};

describe("Team", () => {
  it("counts the portfolio manager as started only after a turn that ran, so that a resumed team session starts it again", async () => {
    const team = await openTeam({});
    team.beforeTurn(pm.id, () => Promise.reject(new Error("boom")));
    team.begin(pm.id, "[opening]");
    await expect(team.settle()).rejects.toThrow("boom");
    expect(promptsOf(pm.id)).toEqual([]);
    expect(startedSaved().has(pm.id)).toBe(false);

    clearPrompts();
    const resumed = await openTeam({});
    expect(resumed.started(pm.id)).toBe(false);
    resumed.begin(pm.id, "[opening]");
    await resumed.settle();
    expect(promptsOf(pm.id)).toEqual(["[opening]"]);
    expect(startedSaved().has(pm.id)).toBe(true);
  });

  it("returns the server's denial to the agent, and stops the team session when the server does not answer", async () => {
    let denied = "";
    const team = await openTeam({
      [pm.id]: async (_, use) => {
        denied = await use("get_status");
        server.status = "throw";
        await use("get_status").catch(() => "");
        return "carry on";
      },
    });
    server.status = "deny";
    team.begin(pm.id, "[go]");
    await expect(team.settle()).rejects.toThrow("does not answer get_status");
    expect(denied).toContain("busy");
  });

  it("runs a failed turn again in the same agent session, and the team sees one turn", async () => {
    const team = await openTeam({
      [pm.id]: async (call, use) => {
        if (call.prompt === RETRY_LINE) return "done";
        await use("place_order", ORDER);
        throw new AgentSessionFailure(
          "error_during_execution: overloaded",
          "s-1",
        );
      },
    });
    team.begin(pm.id, "[opening]");
    await team.settle();
    expect(promptsOf(pm.id)).toEqual(["[opening]", RETRY_LINE]);
    expect(server.orders).toHaveLength(1);
    expect(team.turnsStarted).toBe(1);
    expect(team.unsolved()).toEqual([]);
  });

  it("refuses a sub-agent's call of a tool that writes, and passes on its call of a tool that reads", async () => {
    let placed = "";
    let checked = "";
    const team = await openTeam(
      {
        [pm.id]: async (_, use) => {
          placed = await use("place_order", ORDER);
          checked = await use("get_status").catch(() => "");
          return "";
        },
      },
      undefined,
      bySubagent({}),
    );
    server.status = "deny";
    team.begin(pm.id, "[opening]");
    await team.settle();
    expect(placed).toBe(SUBAGENT_DENIED);
    expect(server.orders).toEqual([]);
    expect(checked).toContain("busy");
  });

  it("interrupts the team session, and does not close it, when the portfolio manager fails every attempt", async () => {
    const team = await openTeam({
      [pm.id]: () =>
        Promise.reject(
          new AgentSessionFailure("error_during_execution: down", "s-pm"),
        ),
    });
    team.begin(pm.id, "[opening]");
    const error = await finish(team).catch((thrown: unknown) => thrown);
    expect(error).toBeInstanceOf(PmUnavailableError);
    expect(promptsOf(pm.id).slice(1)).toEqual([RETRY_LINE, RETRY_LINE]);
    expect(server.closed).toBeUndefined();

    await interruptTeamSession(
      {
        server,
        logs: new LogsFolder(server, folders, pm.id, roster.nameOf, () => {}),
        log: () => {},
        language: "zh",
      },
      pm.id,
      error,
    );
    expect(server.interruptNote).toBe(
      pmUnavailableNote("error_during_execution: down", "zh"),
    );
  });

  it("ends a team session with minutes as soon as no one has work left", async () => {
    const team = await openTeam({});
    team.begin(pm.id, "[opening]");
    await finish(team, () => "Nothing to do today.");
    expect(promptsOf(pm.id)).toEqual(["[opening]"]);
    expect(server.closed).toEqual({
      minutes: "Nothing to do today.",
      unsolved: [],
    });
  });

  it("tells the portfolio manager once about each check that fails, then ends the team session whether or not it passes", async () => {
    server.checks = {
      idealPortfolio: false,
      differencesResolved: false,
      cash: { pct: 80, asOfClose: DATE, needsView: true, viewCheckOn: null },
    };
    const team = await openTeam({
      [pm.id]: (call) => {
        if (call.prompt.includes("write_ideal_portfolio")) {
          server.checks = { ...server.checks, idealPortfolio: true };
        }
        return Promise.resolve("");
      },
    });
    team.begin(pm.id, "[opening]");
    await finish(team);
    const told = (tool: string) =>
      promptsOf(pm.id).filter((prompt) => prompt.includes(tool));
    expect(told("write_ideal_portfolio")).toHaveLength(1);
    expect(told("write_cash_view")).toHaveLength(1);
    expect(told("resolve_differences")).toHaveLength(1);
    expect(server.closed?.minutes).toBeNull();
  });
});
