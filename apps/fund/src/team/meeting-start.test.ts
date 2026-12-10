import { describe, expect, it } from "vitest";
import { cannotBegin } from "./meeting-rules.ts";
import { DATE } from "./testing/fake-server.ts";
import {
  freshTeamEachTest,
  inMessageLog,
  openTeam,
  pm,
  promptsOf,
  risk,
  tech,
  until,
} from "./testing/open-team.ts";
import { reportLine } from "./undelivered.ts";
import { AgentSessionFailure } from "./with-retries.ts";

freshTeamEachTest();

const propose = {
  symbol: "AAPL",
  side: "buy",
  quantity: 3,
  limitPrice: 210,
  validUntil: DATE,
  unfilledPlan: "",
  rationale: "",
};

describe("the start of a meeting", () => {
  it("is denied with the name of a colleague who was just sent a private message or is working on it, writes nothing to the message log, and is allowed once the colleague's report has come, also a blank one", async () => {
    const denied: string[] = [];
    let begun = "";
    const team = await openTeam({
      [pm.id]: async (call, use) => {
        if (call.prompt.includes("[opening]")) {
          const [, spoke] = await Promise.all([
            use("send_private_message", { to: [tech.id], message: "[go]" }),
            use("speak", { message: "[p1]" }),
          ]);
          await until(() => promptsOf(tech.id).length > 0);
          denied.push(spoke, await use("speak", { message: "[p1]" }));
          return "[pm-waits]";
        }
        if (begun === "") begun = await use("speak", { message: "[p2]" });
        return "";
      },
      [tech.id]: async (call) => {
        if (call.prompt.includes("[go]")) {
          await until(() => inMessageLog("[pm-waits]"));
        }
        return "";
      },
    });
    team.begin(pm.id, "[opening]");
    await team.settle();
    expect(denied).toEqual([
      cannotBegin([tech.name]),
      cannotBegin([tech.name]),
    ]);
    expect(inMessageLog("[p1]")).toBe(false);
    expect(begun).toBe("Said.");
  });

  it("is denied in every step of the turn during which a colleague's report came, and the report starts the portfolio manager's next turn", async () => {
    let sent = false;
    const answers: string[] = [];
    const team = await openTeam({
      [pm.id]: async (call, use) => {
        if (call.prompt.includes("[opening]")) {
          await use("send_private_message", { to: [tech.id], message: "[go]" });
          sent = true;
          await until(() => inMessageLog("[t-report]"));
          answers.push(
            await use("speak", { message: "[p1]" }),
            await use("speak", { message: "[p1]" }),
          );
        } else if (call.prompt.includes("[t-report]")) {
          answers.push(await use("speak", { message: "[p2]" }));
        }
        return "";
      },
      [tech.id]: async (call) => {
        if (!call.prompt.includes("[go]")) return "";
        await until(() => sent);
        return "[t-report]";
      },
    });
    team.begin(pm.id, "[opening]");
    await team.settle();
    const denied = cannotBegin([], [tech.name]);
    expect(answers).toEqual([denied, denied, "Said."]);
    expect(promptsOf(pm.id)[1]).toContain(reportLine(tech.name, "[t-report]"));
    expect(inMessageLog("[p1]")).toBe(false);
  });

  it("is denied while an order waits for the risk officer, and the risk officer's report starts the portfolio manager's turn", async () => {
    let denied = "";
    let begun = "";
    const team = await openTeam({
      [pm.id]: async (call, use) => {
        if (call.prompt.includes("[opening]")) {
          await use("propose_order", propose);
          denied = await use("speak", { message: "[p1]" });
          return "[pm-waits]";
        }
        if (call.prompt.includes("[risk-report]")) {
          begun = await use("speak", { message: "[p2]" });
        }
        return "";
      },
      [risk.id]: async (call) => {
        if (call.prompt.includes("[p2]")) return "";
        await until(() => inMessageLog("[pm-waits]"));
        return "[risk-report]";
      },
    });
    team.begin(pm.id, "[opening]");
    await team.settle();
    expect(denied).toBe(cannotBegin([risk.name]));
    expect(begun).toBe("Said.");
  });

  it("does not wait for the risk officer on an order that the portfolio manager cancelled before it was delivered to the risk officer", async () => {
    let begun = "";
    const team = await openTeam({
      [pm.id]: async (call, use) => {
        if (!call.prompt.includes("[opening]")) return "";
        await use("propose_order", propose);
        await use("cancel_order", { orderId: "o1" });
        begun = await use("speak", { message: "[p1]" });
        return "[pm-closing]";
      },
    });
    // The risk officer's turn is scheduled, but its prompt is not built yet.
    team.beforeTurn(risk.id, () =>
      until(() => begun !== "" || inMessageLog("[p1]")),
    );
    team.begin(pm.id, "[opening]");
    await team.settle();
    expect(begun).toBe("Said.");
  });

  it("does not wait for a colleague that is unavailable", async () => {
    let begun = "";
    const team = await openTeam({
      [tech.id]: () =>
        Promise.reject(new AgentSessionFailure("no answer", undefined)),
      [pm.id]: async (call, use) => {
        if (call.prompt.includes("[opening]")) {
          begun = await use("speak", { message: "[p1]" });
        }
        return "";
      },
    });
    team.begin(tech.id, "[go]");
    await team.settle();
    team.begin(pm.id, "[opening]");
    await team.settle();
    expect(begun).toBe("Said.");
  });
});
