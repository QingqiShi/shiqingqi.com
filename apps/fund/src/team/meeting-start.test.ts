import { describe, expect, it } from "vitest";
import { cannotBegin } from "./meeting-rules.ts";
import { DATE } from "./testing/fake-platform.ts";
import {
  freshTeamEachTest,
  onRecord,
  openTeam,
  pm,
  promptsOf,
  risk,
  tech,
  until,
} from "./testing/open-team.ts";
import { reportLine } from "./unheard.ts";
import { SessionFailure } from "./with-retries.ts";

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
  it("is refused with the name of a colleague that was just sent a message or works on it, says nothing then, and is allowed after its report, also a blank one", async () => {
    const refused: string[] = [];
    let begun = "";
    const team = await openTeam({
      [pm.id]: async (call, use) => {
        if (call.prompt.includes("[opening]")) {
          const [, spoke] = await Promise.all([
            use("send_message", { to: [tech.id], message: "[go]" }),
            use("speak", { message: "[p1]" }),
          ]);
          await until(() => promptsOf(tech.id).length > 0);
          refused.push(spoke, await use("speak", { message: "[p1]" }));
          return "[pm-waits]";
        }
        if (begun === "") begun = await use("speak", { message: "[p2]" });
        return "";
      },
      [tech.id]: async (call) => {
        if (call.prompt.includes("[go]")) {
          await until(() => onRecord("[pm-waits]"));
        }
        return "";
      },
    });
    team.begin(pm.id, "[opening]");
    await team.settle();
    expect(refused).toEqual([
      cannotBegin([tech.name]),
      cannotBegin([tech.name]),
    ]);
    expect(onRecord("[p1]")).toBe(false);
    expect(begun).toBe("Said.");
  });

  it("is refused in every step of the turn in which a colleague's report came, which starts the portfolio manager's next turn", async () => {
    let sent = false;
    const answers: string[] = [];
    const team = await openTeam({
      [pm.id]: async (call, use) => {
        if (call.prompt.includes("[opening]")) {
          await use("send_message", { to: [tech.id], message: "[go]" });
          sent = true;
          await until(() => onRecord("[t-report]"));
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
    const refusal = cannotBegin([], [tech.name]);
    expect(answers).toEqual([refusal, refusal, "Said."]);
    expect(promptsOf(pm.id)[1]).toContain(reportLine(tech.name, "[t-report]"));
    expect(onRecord("[p1]")).toBe(false);
  });

  it("is refused while an order waits for the risk officer, whose report starts the portfolio manager's turn", async () => {
    let refused = "";
    let begun = "";
    const team = await openTeam({
      [pm.id]: async (call, use) => {
        if (call.prompt.includes("[opening]")) {
          await use("propose_order", propose);
          refused = await use("speak", { message: "[p1]" });
          return "[pm-waits]";
        }
        if (call.prompt.includes("[risk-report]")) {
          begun = await use("speak", { message: "[p2]" });
        }
        return "";
      },
      [risk.id]: async (call) => {
        if (call.prompt.includes("[p2]")) return "";
        await until(() => onRecord("[pm-waits]"));
        return "[risk-report]";
      },
    });
    team.begin(pm.id, "[opening]");
    await team.settle();
    expect(refused).toBe(cannotBegin([risk.name]));
    expect(begun).toBe("Said.");
  });

  it("does not wait for the risk officer on an order that the portfolio manager cancelled before the risk officer was shown it", async () => {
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
    // The risk officer's turn is decided on and has not been composed yet.
    team.beforeTurn(risk.id, () =>
      until(() => begun !== "" || onRecord("[p1]")),
    );
    team.begin(pm.id, "[opening]");
    await team.settle();
    expect(begun).toBe("Said.");
  });

  it("does not wait for a colleague that is down", async () => {
    let begun = "";
    const team = await openTeam({
      [tech.id]: () =>
        Promise.reject(new SessionFailure("no answer", undefined)),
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
