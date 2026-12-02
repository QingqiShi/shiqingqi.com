import { describe, expect, it } from "vitest";
import { FLOOR_LINE } from "./room.ts";
import {
  health,
  openTeam,
  platform,
  pm,
  promptsOf,
  risk,
  sleep,
  tech,
  freshTeamEachTest,
} from "./testing/open-team.ts";
import { atWorkLine } from "./turn-messages.ts";
import { reportLine } from "./unheard.ts";

freshTeamEachTest();

describe("what the portfolio manager learns of its analysts' work", () => {
  it("tells the portfolio manager that an analyst who sent it a message and works on is still at work", async () => {
    const team = await openTeam({
      [pm.id]: async (call, use) => {
        if (call.prompt.includes("[opening]")) {
          await use("send_message", { to: [tech.id], message: "[go]" });
        }
        return "";
      },
      [tech.id]: async (call, use) => {
        if (!call.prompt.includes("[go]")) return "";
        await sleep(20);
        await use("send_message", { to: [pm.id], message: "[progress]" });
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
    ).toContain(atWorkLine([{ name: tech.name, sent: true }]));
    expect(promptsOf(tech.id).join("\n")).not.toContain("at work");
  });

  it("delivers what an analyst wrote at the end of a turn of work to the portfolio manager alone, whose turn it starts is a working one", async () => {
    const synced: string[] = [];
    const team = await openTeam(
      {
        [pm.id]: async (call, use) => {
          if (call.prompt.includes("[opening]")) {
            await use("send_message", { to: [tech.id], message: "[go]" });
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
      (seatId) => {
        synced.push(seatId);
        return Promise.resolve();
      },
    );
    team.begin(pm.id, "[opening]");
    await team.settle();
    expect(
      platform.entries.find((entry) => entry.body === "[t-report]"),
    ).toMatchObject({ seat: tech.id, kind: "report", toSeats: [pm.id] });
    const heard = promptsOf(pm.id).filter((prompt) =>
      prompt.includes("[t-report]"),
    );
    expect(heard).toHaveLength(1);
    expect(heard[0]).toContain(reportLine(tech.name, "[t-report]"));
    expect(
      platform.entries.find((entry) => entry.body === "[pm-read-report]"),
    ).toMatchObject({ seat: pm.id, kind: "note", toSeats: [] });
    expect(synced.filter((seatId) => seatId === pm.id)).toHaveLength(2);
    expect(team.hearingTurns).toBe(0);
    expect(
      [...promptsOf(health.id), ...promptsOf(risk.id)].join("\n"),
    ).not.toContain("[t-report]");
  });

  it("keeps an analyst's closing private when its only doing in the turn was at the meeting", async () => {
    const team = await openTeam({
      [pm.id]: async (call, use) => {
        if (call.prompt.includes("[opening]")) {
          await use("speak", { message: "[p1]", next: tech.id });
        }
        return "";
      },
      [tech.id]: async (call, use) => {
        if (call.prompt.includes(FLOOR_LINE)) {
          await use("speak", { message: "[t1]" });
          return "[t-closing]";
        }
        return "";
      },
    });
    team.begin(pm.id, "[opening]");
    await team.settle();
    expect(
      platform.entries.find((entry) => entry.body === "[t-closing]"),
    ).toMatchObject({ seat: tech.id, kind: "note", toSeats: [] });
    expect(promptsOf(pm.id).join("\n")).not.toContain("[t-closing]");
  });

  it("delivers the answer of an analyst whose turn began at the meeting and was then shown a message", async () => {
    let spoke = "";
    const team = await openTeam({
      [pm.id]: async (call, use) => {
        if (call.prompt.includes("[opening]")) {
          await use("speak", { message: "[p1]", next: tech.id });
        }
        return "";
      },
      [health.id]: async (call, use) => {
        if (call.prompt.includes("[p1]")) {
          await use("send_message", { to: [tech.id], message: "[h-question]" });
        }
        return "";
      },
      [tech.id]: async (call, use) => {
        if (!call.prompt.includes(FLOOR_LINE)) return "";
        for (let i = 0; i < 400; i++) {
          if (platform.entries.some((entry) => entry.body === "[h-question]"))
            break;
          await sleep(5);
        }
        spoke = await use("speak", { message: "[t1]" });
        return "[t-answer]";
      },
    });
    team.begin(pm.id, "[opening]");
    await team.settle();
    expect(spoke).toContain("[h-question]");
    expect(
      platform.entries.find((entry) => entry.body === "[t-answer]"),
    ).toMatchObject({ seat: tech.id, kind: "report", toSeats: [pm.id] });
  });

  it("writes no report of a working turn that ends with nothing written, and the portfolio manager gets no turn from it", async () => {
    const team = await openTeam({
      [pm.id]: async (call, use) => {
        if (call.prompt.includes("[opening]")) {
          await use("send_message", { to: [tech.id], message: "[go]" });
        }
        return "";
      },
      [tech.id]: async (call, use) => {
        if (call.prompt.includes("[go]")) await use("get_orders");
        return "";
      },
    });
    team.begin(pm.id, "[opening]");
    await team.settle();
    expect(platform.entries.some((entry) => entry.kind === "report")).toBe(
      false,
    );
    expect(promptsOf(pm.id)).toHaveLength(1);
  });

  it("never tells the portfolio manager that an analyst whose report it reads is still at work", async () => {
    const team = await openTeam(
      {
        [pm.id]: async (call, use) => {
          if (call.prompt.includes("[opening]")) {
            await use("send_message", { to: [tech.id], message: "[go]" });
          }
          return "";
        },
        [tech.id]: async (call, use) => {
          if (!call.prompt.includes("[go]")) return "";
          await use("get_orders");
          return "[t-report]";
        },
      },
      async (seatId) => {
        if (seatId !== tech.id) return;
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
    ).toContain(atWorkLine([]));
  });
});
