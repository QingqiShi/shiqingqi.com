import { describe, expect, it } from "vitest";
import { EMPTY_BODY } from "#src/fund/message-log/empty-body.ts";
import { CALLED_ON_LINE } from "./meeting-rules.ts";
import {
  health,
  openTeam,
  server,
  pm,
  promptsOf,
  risk,
  sleep,
  tech,
  freshTeamEachTest,
  inMessageLog,
  until,
} from "./testing/open-team.ts";
import { busyLine } from "./turn-messages.ts";
import { reportLine } from "./undelivered.ts";

freshTeamEachTest();

describe("what the portfolio manager learns of its analysts' work", () => {
  it("tells the portfolio manager that an analyst is still busy when the analyst sent it a private message and keeps working", async () => {
    const team = await openTeam({
      [pm.id]: async (call, use) => {
        if (call.prompt.includes("[opening]")) {
          await use("send_private_message", { to: [tech.id], message: "[go]" });
        }
        return "";
      },
      [tech.id]: async (call, use) => {
        if (!call.prompt.includes("[go]")) return "";
        await sleep(20);
        await use("send_private_message", {
          to: [pm.id],
          message: "[progress]",
        });
        for (let i = 0; i < 400; i++) {
          if (promptsOf(pm.id).some((prompt) => prompt.includes("[progress]")))
            break;
          await sleep(5);
        }
        return "";
      },
    });
    team.begin(pm.id, "[opening]");
    await team.settle();
    expect(
      promptsOf(pm.id).find((prompt) => prompt.includes("[progress]")),
    ).toContain(busyLine([{ name: tech.name, sent: true }]));
    expect(promptsOf(tech.id).join("\n")).not.toContain(
      busyLine([{ name: tech.name, sent: true }]).split(":")[0],
    );
  });

  it("delivers what an analyst wrote at the end of a turn to the portfolio manager only, and the PM's turn that it starts is not one that only heard speech", async () => {
    const synced: string[] = [];
    const team = await openTeam(
      {
        [pm.id]: async (call, use) => {
          if (call.prompt.includes("[opening]")) {
            await use("send_private_message", {
              to: [tech.id],
              message: "[go]",
            });
            return "[pm-opening]";
          }
          return call.prompt.includes("[t-report]") ? "[pm-read-report]" : "";
        },
        [tech.id]: async (call, use) => {
          if (!call.prompt.includes("[go]")) return "";
          await use("get_orders");
          return "[t-report]";
        },
      },
      (agentId) => {
        synced.push(agentId);
        return Promise.resolve();
      },
    );
    team.begin(pm.id, "[opening]");
    await team.settle();
    expect(
      server.entries.find((entry) => entry.body === "[t-report]"),
    ).toMatchObject({ agent: tech.id, kind: "report", toAgents: [pm.id] });
    const heard = promptsOf(pm.id).filter((prompt) =>
      prompt.includes("[t-report]"),
    );
    expect(heard).toHaveLength(1);
    expect(heard[0]).toContain(reportLine(tech.name, "[t-report]"));
    expect(
      server.entries.find((entry) => entry.body === "[pm-read-report]"),
    ).toMatchObject({ agent: pm.id, kind: "note", toAgents: [] });
    expect(synced.filter((agentId) => agentId === pm.id)).toHaveLength(2);
    expect(team.hearingTurns).toBe(0);
    expect(
      [...promptsOf(health.id), ...promptsOf(risk.id)].join("\n"),
    ).not.toContain("[t-report]");
  });

  it("keeps an analyst's closing text as a note, not a report, when the analyst did nothing in the turn except speak at the meeting", async () => {
    const team = await openTeam({
      [pm.id]: async (call, use) => {
        if (call.prompt.includes("[opening]")) {
          await use("speak", { message: "[p1]", next: tech.id });
        }
        return "";
      },
      [tech.id]: async (call, use) => {
        if (call.prompt.includes(CALLED_ON_LINE)) {
          await use("speak", { message: "[t1]" });
          return "[t-closing]";
        }
        return "";
      },
    });
    team.begin(pm.id, "[opening]");
    await team.settle();
    expect(
      server.entries.find((entry) => entry.body === "[t-closing]"),
    ).toMatchObject({ agent: tech.id, kind: "note", toAgents: [] });
    expect(promptsOf(pm.id).join("\n")).not.toContain("[t-closing]");
  });

  it("gives the portfolio manager no report for a turn that started from speech and ends while the meeting is on, even when the analyst worked in that turn", async () => {
    let afterClosing = "";
    const team = await openTeam({
      [pm.id]: async (call, use) => {
        if (call.prompt.includes("[opening]")) {
          await use("speak", { message: "[p1]" });
          await until(() => inMessageLog("[t-closing]"));
          afterClosing = await use("get_orders");
        }
        return "";
      },
      [tech.id]: async (call, use) => {
        if (!call.prompt.includes("[p1]")) return "";
        await use("get_orders");
        return "[t-closing]";
      },
    });
    team.begin(pm.id, "[opening]");
    await team.settle();
    expect(
      server.entries.find((entry) => entry.body === "[t-closing]"),
    ).toMatchObject({ agent: tech.id, kind: "note", toAgents: [] });
    expect(afterClosing).not.toContain("[t-closing]");
    expect(promptsOf(pm.id).join("\n")).not.toContain("[t-closing]");
  });

  it("delivers what the risk officer wrote at the end of a turn as its report, and delivers an empty report for an agent that wrote nothing", async () => {
    let sent = "";
    const team = await openTeam({
      [pm.id]: async (call, use) => {
        if (call.prompt.includes("[opening]")) {
          sent = await use("send_private_message", {
            to: [risk.id, tech.id],
            message: "[go]",
          });
        }
        return "";
      },
      [risk.id]: () => Promise.resolve("[risk-report]"),
    });
    team.begin(pm.id, "[opening]");
    await team.settle();
    const heard = [sent, ...promptsOf(pm.id)].join("\n");
    expect(heard).toContain(reportLine(risk.name, "[risk-report]"));
    expect(heard).toContain(reportLine(tech.name, EMPTY_BODY.report));
  });

  it("never tells the portfolio manager that an analyst whose report it reads is still busy", async () => {
    const team = await openTeam(
      {
        [pm.id]: async (call, use) => {
          if (call.prompt.includes("[opening]")) {
            await use("send_private_message", {
              to: [tech.id],
              message: "[go]",
            });
          }
          return "";
        },
        [tech.id]: async (call, use) => {
          if (!call.prompt.includes("[go]")) return "";
          await use("get_orders");
          return "[t-report]";
        },
      },
      async (agentId) => {
        if (agentId !== tech.id) return;
        // The report is out while the analyst's turn still syncs its files.
        for (let i = 0; i < 400; i++) {
          if (promptsOf(pm.id).some((prompt) => prompt.includes("[t-report]")))
            return;
          await sleep(5);
        }
      },
    );
    team.begin(pm.id, "[opening]");
    await team.settle();
    expect(
      promptsOf(pm.id).find((prompt) => prompt.includes("[t-report]")),
    ).toContain(busyLine([]));
  });
});
