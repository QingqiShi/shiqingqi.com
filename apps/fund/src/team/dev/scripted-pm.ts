import { addDays } from "#src/fund/ledger/add-days.ts";
import { addTradingDays } from "#src/fund/market/add-trading-days.ts";
import { pmAgent } from "../roster.ts";
import type { TeamFolders } from "../team-folders.ts";
import type { AgentSessionCall } from "../team.ts";
import { bashIn, callTool, inOwnFolder, writeCommand } from "./call-tool.ts";
import type { Received } from "./check-message-log.ts";
import {
  ScriptedStop,
  scriptedWaits,
  type ScriptedProcess,
} from "./scripted-waits.ts";

export const pm = pmAgent();

/** The runner processes of the scripted days. The first day takes two, and the first of them is interrupted. */
export const PROCESS = { day1Cut: 0, day1Resume: 1, day2: 2 } as const;

/** A file that the portfolio manager keeps in its own folder. */
export const ownFile = "notes/kept.md";
export const ownText = "[scripted] a note kept in my own folder";
/** A question that the PM opens on day 1 and does not close. */
export const openQuestion =
  "[scripted] How many customers renew for a second year?";
export const reminder = "[scripted] check the quarterly filings";
/** The view that the scripted cases rest on. */
export const heldView = "new-markets";
/** A file that the portfolio manager writes in the team's folder: a draft in the first runner process of day 1, and the final text in the second. */
export const teamFile = "plans/next-steps.md";
export const draftPlan = "[scripted] draft of the next steps";
const finalPlan = "[scripted] the next steps";
/** The summary that the portfolio manager writes on each scripted day. */
const summaries = [
  "[scripted] The fund bought AAPL and MSFT.",
  "[scripted] A quiet day. The cash waits for the two buys.",
] as const;

/** True when `prompt` is the runner's reminder that cash above 10% has no current cash view. */
export const toldCashView = (prompt: string) =>
  prompt.includes("Write one with write_cash_view");

/** True when `prompt` is a first message that says the fund's screen has no conditions yet. */
export const toldNoScreen = (prompt: string) =>
  prompt.includes("The fund's screen has no conditions yet.");

/** The two trading days that end on `lastDate`. */
export function scriptedDates(lastDate: string): string[] {
  return [addTradingDays(lastDate, -1), lastDate];
}

/** The first id in a tool answer, which is the order's own when the answer is an order. */
export function firstId(text: string): string | undefined {
  return /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/.exec(
    text,
  )?.[0];
}

type Tool = (name: string, input: Record<string, unknown>) => Promise<string>;

/**
 * The portfolio manager of the scripted days, with no model. What it does
 * depends on the runner process and on which of its turns this is. A real
 * price is needed for each case and order, so the stocks are ones that the
 * local market data source knows. `answers` keeps the messages and tool
 * answers that the checks read.
 *
 * In its first turn, told that the fund's screen has no conditions, the PM
 * sets them and runs the screen.
 *
 * Day 1, runner process 1: the PM writes a draft of a plan in the team's
 * folder and a file in its own folder. It writes a view, and a second one that it drops, and
 * has a case refused that rests on a view it does not hold. It writes a
 * case that rests on the held view, with a bear case, and places a buy that
 * opens at once. It then tries three buys that the server refuses: one with
 * no case, one of a new stock whose case has no bear case, and one above
 * the purchase limit. It sets a reminder for the next day. Told that cash
 * has no current cash view, it stops on a scripted stop.
 *
 * Day 1, runner process 2: the session resumes. The PM answers the bear
 * case, buys the second stock, and tries a buy that the server refuses for
 * the limit on one main risk. It cancels one order, reads the open orders
 * and writes the final plan and its summary, but no cash view. Told again that cash has no
 * cash view, it does nothing, so the day ends without one.
 *
 * Day 2: the PM reads its reminder and the file it kept, and writes a cash
 * view and its summary, so the day ends with no reminder.
 */
export function scriptedPm({
  folders,
  dates,
  answers,
  now,
}: {
  folders: TeamFolders;
  dates: readonly string[];
  answers: Map<string, string>;
  now: () => ScriptedProcess;
}): (call: AgentSessionCall, turn: Received) => Promise<string> {
  const { pause } = scriptedWaits(now);

  const aView = (tool: Tool, name: string, date: string, dropReason?: string) =>
    tool("write_view", {
      name,
      title: "[scripted] Big companies win new markets",
      status: dropReason === undefined ? "held" : "dropped",
      claim:
        "[scripted] Within three years, the large companies earn a quarter of their revenue from products they do not sell today.",
      marketBelieves:
        "[scripted] Prices imply growth at the rate of the economy: the consensus estimates show no new revenue.",
      steps: [
        {
          id: "research",
          label: "[scripted] More research",
          area: "Companies",
          step: "[scripted] The companies spend more on research each year.",
          evidence: "[scripted] Their annual reports, research spending line.",
          kind: "fact",
          push: "up",
        },
        {
          id: "new-buyers",
          label: "[scripted] New buyers",
          area: "Customers",
          step: "[scripted] The new products reach buyers that the old ones never did.",
          evidence: "[scripted] Early orders from new kinds of customers.",
          kind: "judgement",
          push: "up",
        },
        {
          id: "margins",
          label: "[scripted] Lower prices",
          area: "Profits",
          step: "[scripted] The new products start at lower prices than the old ones.",
          evidence: "[scripted] Past launches started below the old prices.",
          kind: "judgement",
          push: "down",
        },
      ],
      links: [
        {
          from: "research",
          to: "new-buyers",
          how: "[scripted] The spending goes to products for other uses.",
        },
        {
          from: "research",
          to: "margins",
          how: "[scripted] The products are sold early, before costs fall.",
        },
        {
          from: "new-buyers",
          to: "conclusion",
          how: "[scripted] Their orders are revenue that did not exist before.",
        },
        {
          from: "margins",
          to: "conclusion",
          how: "[scripted] Lower prices slow the growth of the revenue.",
        },
      ],
      lines: [
        {
          name: "Research",
          title: "[scripted] Research finds buyers the companies never had",
          story:
            "[scripted] The companies spend more on research each year. The spending goes to products for other uses, and those reach new buyers.",
          steps: ["research", "new-buyers"],
        },
        {
          name: "Prices",
          title: "[scripted] New products start cheap",
          story:
            "[scripted] The products are sold early, before costs fall, so each sale earns less at first.",
          steps: ["research", "margins"],
        },
      ],
      ifWrong: {
        title: "[scripted] The old products stay the whole business",
        story:
          "[scripted] If the companies cut their research, no new product comes, and the claim fails.",
        steps: [
          {
            id: "research-cut",
            label: "[scripted] Budgets are cut",
            area: "Companies",
            step: "[scripted] The companies cut research to protect profits.",
            evidence: "[scripted] They did so in the last downturn.",
            kind: "judgement",
            push: "down",
          },
        ],
        links: [
          {
            from: "research-cut",
            to: "conclusion",
            how: "[scripted] Without research there is nothing new to sell.",
          },
        ],
      },
      weakest: {
        step: "margins",
        why: "[scripted] New markets often start at lower prices.",
      },
      weighing:
        "[scripted] The new buyers add more revenue than the lower prices take away.",
      signals: [
        {
          signal:
            "[scripted] New product revenue below 5% of the total in the next annual report",
          checkBy: addDays(date, 120),
        },
      ],
      checkOn: addDays(date, 3 * 365),
      confidence: 0.6,
      ...(dropReason === undefined
        ? {
            counterCase:
              "[scripted] Large companies rarely win new markets; most launches fail.",
            counterAnswer:
              "[scripted] These launches sell to customers the companies already serve.",
          }
        : { dropReason }),
    });
  const aCase = (
    tool: Tool,
    symbol: string,
    date: string,
    bear: boolean,
    views: string[] = [heldView],
  ) =>
    tool("write_own_case", {
      symbol,
      conclusion: `[scripted] The fund owns ${symbol} because its new products reach buyers it never had, and most investors have not noticed yet.`,
      marketBelieves: `[scripted] The market believes ${symbol}'s growth has peaked.`,
      whyWrong:
        "[scripted] The market gets the step new-buyers of the view wrong: its new products are not in the forecasts yet.",
      edgeKind: "view",
      views,
      proof: "[scripted] The next quarterly report shows the new revenue.",
      proofBy: addDays(date, 90),
      wrongIf: [
        { condition: "[scripted] Revenue growth below 5%", checkBy: null },
      ],
      scenarios: {
        downside: { price: 100, by: addDays(date, 365) },
        base: { price: 600, by: addDays(date, 365) },
        upside: { price: 900, by: addDays(date, 365) },
      },
      confidence: 0.6,
      mainRisk: "big tech",
      ...(bear
        ? {
            bearCase:
              "[scripted] Growth slows as the new products replace old ones.",
            bearAnswer:
              "[scripted] The new products open markets the old ones never reached.",
          }
        : {}),
    });
  const buy = (tool: Tool, symbol: string, quantity: number, date: string) =>
    tool("place_order", {
      symbol,
      side: "buy",
      quantity,
      limitPrice: 100,
      validUntil: addDays(date, 14),
      unfilledPlan: "[scripted] try again next week",
    });

  async function playPm(prompt: string, tool: Tool): Promise<string> {
    const { processIndex, day, turns } = now();
    const date = dates[day];
    const turn = turns.length;
    if (turn === 1 && toldNoScreen(prompt)) {
      await tool("write_screen", {
        conditions: [
          { measure: "market_value_usd", above: 100_000_000_000 },
          { measure: "return_on_capital_pct", above: 20 },
        ],
        movers: { movePct: 7, minMarketValueUsd: 10_000_000_000 },
        reason:
          "[scripted] Large companies that earn well on their capital, and the large ones that moved sharply.",
      });
      await tool("get_screen", {});
    }
    const writePlan = (text: string) =>
      tool("bash", {
        command: bashIn(folders.files, writeCommand(teamFile, text)),
      });

    if (processIndex === PROCESS.day1Cut && turn === 1) {
      answers.set("d1-opening", prompt);
      await writePlan(draftPlan);
      await tool("bash", {
        command: inOwnFolder(folders, pm.id, writeCommand(ownFile, ownText)),
      });
      await tool("get_status", {});
      await aView(tool, heldView, date);
      await aView(tool, "old-markets", date);
      await aView(
        tool,
        "old-markets",
        date,
        "[scripted] The old products sell less each year.",
      );
      answers.set(
        "refused-dropped-view",
        await aCase(tool, "AAPL", date, true, ["old-markets"]),
      );
      await aCase(tool, "AAPL", date, true);
      answers.set("order-aapl", await buy(tool, "AAPL", 2, date));
      answers.set("refused-no-case", await buy(tool, "NVDA", 2, date));
      await tool("open_question", { symbol: "MSFT", question: openQuestion });
      await aCase(tool, "MSFT", date, false);
      answers.set("refused-no-bear-case", await buy(tool, "MSFT", 2, date));
      answers.set("refused-purchase-limit", await buy(tool, "AAPL", 200, date));
      await tool("set_reminder", { dueOn: dates[1], body: reminder });
      return "[note-pm-d1-1] AAPL is bought; MSFT waits for its bear case.";
    }
    if (processIndex === PROCESS.day1Cut && turn === 2) {
      answers.set("d1-told", prompt);
      throw new ScriptedStop("stopped before the cash view");
    }
    if (processIndex === PROCESS.day1Resume && turn === 1) {
      answers.set("d1-resume", prompt);
      await aCase(tool, "MSFT", date, true);
      answers.set("order-msft", await buy(tool, "MSFT", 2, date));
      answers.set("order-aapl-big", await buy(tool, "AAPL", 90, date));
      answers.set("refused-main-risk", await buy(tool, "MSFT", 60, date));
      answers.set(
        "cancelled",
        await tool("cancel_order", {
          orderId: firstId(answers.get("order-aapl-big") ?? ""),
          reason: "[scripted] too large for now",
        }),
      );
      answers.set("orders", await tool("get_orders", { status: ["open"] }));
      await writePlan(finalPlan);
      await tool("write_summary", { text: summaries[0] });
      return "[note-pm-d1-2] MSFT is bought as well.";
    }
    if (processIndex === PROCESS.day1Resume && turn === 2) {
      return "[note-pm-d1-3] The cash view waits for tomorrow.";
    }
    if (processIndex === PROCESS.day2 && turn === 1) {
      answers.set("d2-opening", prompt);
      answers.set("d2-reminders", await tool("get_reminders", { due: true }));
      answers.set(
        "d2-own-file",
        await tool("bash", {
          command: inOwnFolder(folders, pm.id, `cat ${ownFile}`),
        }),
      );
      await tool("write_cash_view", {
        view: "[scripted] The two buys fill within a week at their limits; until then the cash waits for them.",
        checkOn: addDays(date, 7),
      });
      await tool("write_summary", { text: summaries[1] });
      return "[note-pm-d2-1] A quiet day.";
    }
    throw new Error(
      `No scripted turn of the PM in runner process ${String(processIndex + 1)}, turn ${String(turn)}: ${prompt.slice(-200)}`,
    );
  }

  return async (call, turn) => {
    const tool: Tool = async (name, input) => {
      await pause(pm.id, "tool");
      const text = await callTool(turn, call.tools, name, input);
      turn.answeredAt.push(Date.now());
      return text;
    };
    const wrote = await playPm(call.prompt, tool);
    await pause(pm.id, "close");
    return wrote;
  };
}
