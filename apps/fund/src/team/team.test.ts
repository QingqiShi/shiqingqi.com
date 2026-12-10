import { describe, expect, it } from "vitest";
import { DeliveryFile } from "./delivery-file.ts";
import { pmUnavailableNote } from "./finish-day.ts";
import { interruptedMeeting } from "./interrupted-meeting.ts";
import { LogsFolder } from "./logs-folder.ts";
import { CALLED_ON_LINE } from "./meeting-rules.ts";
import { Roster } from "./roster.ts";
import {
  finishDay,
  interruptTeamSession,
  PmUnavailableError,
  wrapUpLine,
} from "./run-team-session.ts";
import { runnerEventLines } from "./runner-events.ts";
import {
  signOffRequest,
  signOffResult,
  unsignedLine,
} from "./sign-off-request.ts";
import type { Team } from "./team.ts";
import { DATE, TEAM_SESSION } from "./testing/fake-server.ts";
import {
  clearPrompts,
  folders,
  health,
  openTeam,
  server,
  pm,
  promptsOf,
  risk,
  roster,
  sleep,
  tech,
  replaceRoster,
  freshTeamEachTest,
  inMessageLog,
  until,
} from "./testing/open-team.ts";
import { agentUnavailableLine } from "./unavailable-agents.ts";
import { UsageReport } from "./usage-report.ts";
import { RETRY_LINE, AgentSessionFailure } from "./with-retries.ts";

const SIGN_OFF = signOffRequest([]).split("\n\n")[0];
const SIGN_OFF_RESULT = signOffResult([]).split("\n\n")[0];

freshTeamEachTest();

const savedDeliveries = () =>
  new DeliveryFile(folders, DATE, TEAM_SESSION).load();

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

const delivered = (
  positions: number[],
  orders: string[],
  decisions: string[],
) => ({
  positions: new Set(positions),
  orders: new Set(orders),
  decisions: new Set(decisions),
});

describe("Team", () => {
  it("counts nothing as delivered or started for a turn whose agent session never ran", async () => {
    server.entries.push({
      position: 1,
      agent: health.id,
      kind: "private_message",
      toAgents: [pm.id],
      toEveryone: false,
      body: "[msg-to-pm]",
    });
    const team = await openTeam({
      [tech.id]: () => Promise.reject(new Error("boom")),
    });
    team.beforeTurn(pm.id, () => sleep(30));
    team.begin(pm.id, "[opening]");
    team.begin(tech.id, "[go]");
    await expect(team.settle()).rejects.toThrow("boom");
    expect(promptsOf(pm.id)).toEqual([]);
    const saved = savedDeliveries();
    expect(saved.started.has(pm.id)).toBe(false);
    expect(saved.delivered.get(pm.id)?.positions.has(1)).not.toBe(true);

    clearPrompts();
    const resumed = await openTeam({});
    expect(resumed.started(pm.id)).toBe(false);
    resumed.begin(pm.id, "[opening]");
    await resumed.settle();
    expect(promptsOf(pm.id)[0]).toContain("[msg-to-pm]");
    expect(savedDeliveries().started.has(pm.id)).toBe(true);
  });

  it("stops the team session when the turn of the agent that the PM called on fails, and the runner events keep the meeting that it interrupted", async () => {
    const team = await openTeam({
      [pm.id]: async (_, use) => {
        await use("speak", { message: "[p1]", next: tech.id });
        return "";
      },
      [tech.id]: (call) =>
        call.prompt.includes(CALLED_ON_LINE)
          ? Promise.reject(new Error("floor boom"))
          : Promise.resolve(""),
    });
    team.begin(pm.id, "[opening]");
    await expect(team.settle()).rejects.toThrow("floor boom");
    expect(
      interruptedMeeting(runnerEventLines(folders, DATE), TEAM_SESSION),
    ).toEqual({
      calledOn: tech.id,
    });
  });

  it("returns the server's denial to the agent, and stops the team session when the server does not answer", async () => {
    let denied = "";
    const team = await openTeam({
      [tech.id]: async (_, use) => {
        denied = await use("get_status");
        server.status = "throw";
        await use("get_status").catch(() => "");
        return "carry on";
      },
    });
    server.status = "deny";
    team.begin(tech.id, "[go]");
    await expect(team.settle()).rejects.toThrow("does not answer get_status");
    expect(denied).toContain("busy");
  });

  it("when resumed, gives each agent only the private messages, orders and decisions of this team session that were not delivered to it yet, and nothing for a proposal from an earlier team session", async () => {
    server.entries = [1, 2].map((position) => ({
      position,
      agent: pm.id,
      kind: "private_message",
      toAgents: [tech.id],
      toEveryone: false,
      body: `[msg-${String(position)}]`,
    }));
    server.orders = [
      {
        id: "o0",
        teamSessionId: "team-session-0",
        status: "proposed",
        signedBy: null,
      },
      { id: "o1", status: "proposed", signedBy: null },
      { id: "o2", status: "approved", signedBy: risk.id },
      { id: "o3", status: "vetoed", signedBy: risk.id },
    ];
    await new DeliveryFile(folders, DATE, TEAM_SESSION).save({
      delivered: new Map([
        [risk.id, delivered([], ["o1"], [])],
        [pm.id, delivered([1, 2], [], ["o3"])],
        [tech.id, delivered([1], [], [])],
      ]),
      started: new Set([pm.id, risk.id, tech.id, health.id]),
    });
    const team = await openTeam({});
    await team.settle();
    await team.closed("closed");
    expect(promptsOf(risk.id)).toEqual([]);
    expect(promptsOf(tech.id)).toHaveLength(1);
    expect(promptsOf(tech.id)[0]).toContain("[msg-2]");
    expect(promptsOf(tech.id)[0]).not.toContain("[msg-1]");
    const results = () =>
      promptsOf(pm.id).filter((prompt) => prompt.includes(SIGN_OFF_RESULT));
    expect(results()).toHaveLength(1);
    expect([
      ...(savedDeliveries().delivered.get(pm.id)?.decisions ?? []),
    ]).toEqual(["o2", "o3"]);

    server.orders.push({ id: "o4", status: "proposed", signedBy: null });
    clearPrompts();
    await (await openTeam({})).settle();
    expect(results()).toEqual([]);
    expect(promptsOf(risk.id)).toHaveLength(1);
    expect(promptsOf(risk.id)[0]).toContain(SIGN_OFF);
    expect(promptsOf(risk.id)[0]).toContain("o4");
  });

  it("runs a failed turn again in the same agent session, and the team sees one turn", async () => {
    const team = await openTeam({
      [pm.id]: async (call, use) => {
        if (call.prompt === RETRY_LINE) return "done";
        if (!call.prompt.includes("[opening]")) return "";
        await use("send_private_message", { to: [tech.id], message: "[go]" });
        await use("propose_order", {
          symbol: "AAPL",
          side: "buy",
          quantity: 3,
          limitPrice: 210,
          validUntil: DATE,
          unfilledPlan: "",
          rationale: "",
        });
        throw new AgentSessionFailure(
          "error_during_execution: overloaded",
          "s-1",
        );
      },
    });
    team.begin(pm.id, "[opening]");
    await team.settle();
    expect(promptsOf(pm.id)[1]).toBe(RETRY_LINE);
    expect(server.orders).toHaveLength(1);
    expect(promptsOf(tech.id)).toHaveLength(1);
    expect(promptsOf(risk.id)).toHaveLength(1);
    expect(promptsOf(risk.id)[0]).toContain(SIGN_OFF);
    expect(
      server.entries.filter((entry) => entry.body === "[go]"),
    ).toHaveLength(1);
    expect(team.unsolved()).toEqual([]);
  });

  it("delivers a private message to a busy agent during its turn, and starts no turn of its own for it", async () => {
    let given: string | undefined;
    const team = await openTeam({
      [tech.id]: async (call) => {
        if (!call.prompt.includes("[go-t]")) return "";
        await until(() => inMessageLog("[stop]"));
        const message = call.midTurn.take();
        given = message?.text;
        message?.delivered();
        expect(call.midTurn.take()).toBeUndefined();
        return "[stopped]";
      },
      [pm.id]: async (call, use) => {
        if (call.prompt.includes("[go-p]")) {
          await use("send_private_message", {
            to: [tech.id],
            message: "[stop]",
          });
        }
        return "";
      },
    });
    team.begin(tech.id, "[go-t]");
    team.give(pm.id, "[go-p]");
    await team.settle();
    expect(given).toContain("[stop]");
    expect(promptsOf(tech.id)).toHaveLength(1);
    expect(promptsOf(pm.id).at(-1)).toContain("[stopped]");
  });

  it("delivers a private message that an agent session took and did not deliver in the agent's next turn, once", async () => {
    const team = await openTeam({
      [tech.id]: async (call) => {
        if (!call.prompt.includes("[go-t]")) return "";
        await until(() => inMessageLog("[stop]"));
        call.midTurn.take()?.returned();
        return "";
      },
      [pm.id]: async (call, use) => {
        if (call.prompt.includes("[go-p]")) {
          await use("send_private_message", {
            to: [tech.id],
            message: "[stop]",
          });
        }
        return "";
      },
    });
    team.begin(tech.id, "[go-t]");
    team.give(pm.id, "[go-p]");
    await team.settle();
    expect(promptsOf(tech.id)).toHaveLength(2);
    expect(
      promptsOf(tech.id).filter((prompt) => prompt.includes("[stop]")),
    ).toHaveLength(1);
  });

  it("leaves a colleague that fails every attempt to the portfolio manager, and only a private message from the portfolio manager starts the colleague's next turn", async () => {
    const reason = "error_during_execution: no answer";
    const team = await openTeam({
      [tech.id]: (call) =>
        call.prompt.includes("[pm-retry]")
          ? Promise.resolve("back")
          : Promise.reject(new AgentSessionFailure(reason, undefined)),
      [health.id]: async (call, use) => {
        if (call.prompt.includes("[go-h]")) {
          await use("send_private_message", {
            to: [tech.id],
            message: "[h-msg]",
          });
        }
        return "";
      },
      [pm.id]: async (call, use) => {
        if (call.prompt.includes("[nudge]")) {
          await use("send_private_message", {
            to: [tech.id],
            message: "[pm-retry]",
          });
        }
        return "";
      },
    });
    team.begin(tech.id, "[go-t]");
    await team.settle();
    expect(promptsOf(tech.id)).toHaveLength(3);
    expect(team.unsolved()).toEqual([{ agentId: tech.id, reason }]);
    expect(
      promptsOf(pm.id).filter((prompt) =>
        prompt.includes(agentUnavailableLine(tech, reason, 3)),
      ),
    ).toHaveLength(1);

    team.give(health.id, "[go-h]");
    await team.settle();
    expect(promptsOf(health.id)).toHaveLength(1);
    expect(promptsOf(tech.id)).toHaveLength(3);

    team.give(pm.id, "[nudge]");
    await team.settle();
    expect(promptsOf(tech.id)).toHaveLength(4);
    expect(promptsOf(tech.id)[3]).toContain("[h-msg]");
    expect(promptsOf(tech.id)[3]).toContain("[go-t]");
    expect(team.unsolved()).toEqual([]);
  });

  it("interrupts the team session, and does not close it, when the portfolio manager fails every attempt", async () => {
    let techDone = false;
    const team = await openTeam({
      [pm.id]: () =>
        Promise.reject(
          new AgentSessionFailure("error_during_execution: down", "s-pm"),
        ),
      [tech.id]: async () => {
        await sleep(20);
        techDone = true;
        return "";
      },
    });
    team.begin(pm.id, "[opening]");
    team.begin(tech.id, "[go]");
    const error = await finish(team).catch((thrown: unknown) => thrown);
    expect(error).toBeInstanceOf(PmUnavailableError);
    expect(techDone).toBe(true);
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

  it("tells the portfolio manager once, when the team session is quiet, about an order that the risk officer has not decided on", async () => {
    const order = {
      id: "o1",
      symbol: "AAPL",
      side: "buy",
      quantity: 3,
      limitPrice: 210,
    };
    server.orders = [{ ...order, status: "proposed", signedBy: null }];
    const team = await openTeam({});
    await finish(team);
    expect(promptsOf(risk.id)[0]).toContain(SIGN_OFF);
    expect(
      promptsOf(pm.id).filter((prompt) =>
        prompt.includes(unsignedLine([order])),
      ),
    ).toHaveLength(1);
    expect(server.closed?.minutes).toBeNull();
  });

  it("ends a team session with minutes as soon as no one has work left", async () => {
    const team = await openTeam({});
    team.begin(pm.id, "[opening]");
    await finish(team, () => "Nothing to do today.");
    expect(
      promptsOf(pm.id).filter((prompt) =>
        prompt.includes("No one has work left"),
      ),
    ).toEqual([]);
    expect(server.closed?.minutes).toBe("Nothing to do today.");
  });

  it("reminds the portfolio manager once of the minutes, then ends the team session without them", async () => {
    const team = await openTeam({
      [pm.id]: async (call, use) => {
        if (call.prompt.includes(wrapUpLine(folders.files, DATE))) {
          await use("send_private_message", {
            to: [tech.id],
            message: "[one more]",
          });
        }
        return "";
      },
      [tech.id]: async (call, use) => {
        if (call.prompt.includes("[one more]")) {
          await use("send_private_message", { to: [pm.id], message: "[done]" });
        }
        return "";
      },
    });
    team.begin(pm.id, "[opening]");
    await finish(team);
    expect(
      promptsOf(pm.id).filter((prompt) =>
        prompt.includes(wrapUpLine(folders.files, DATE)),
      ),
    ).toHaveLength(1);
    expect(promptsOf(tech.id).at(-1)).toContain("[one more]");
    expect(server.closed?.minutes).toBeNull();
  });

  it("runs and closes a team session with no analysts on the team", async () => {
    replaceRoster(new Roster());
    const team = await openTeam({
      [pm.id]: async (call, use) => {
        if (call.prompt.includes("[opening]")) {
          await use("send_private_message", {
            to: [risk.id],
            message: "[pm-to-risk]",
          });
        }
        return "";
      },
      [risk.id]: async (call, use) => {
        if (call.prompt.includes("[pm-to-risk]")) {
          await use("send_private_message", {
            to: [pm.id],
            message: "[risk-to-pm]",
          });
        }
        return "";
      },
    });
    team.begin(pm.id, "[opening]");
    team.begin(risk.id, "[go]");
    await finish(team);
    expect(
      promptsOf(pm.id).filter((prompt) => prompt.includes("[risk-to-pm]")),
    ).toHaveLength(1);
    expect(server.closed).toEqual({ minutes: null, unsolved: [] });
  });
});
