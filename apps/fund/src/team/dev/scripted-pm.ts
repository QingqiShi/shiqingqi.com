import { addDays } from "#src/fund/ledger/add-days.ts";
import { addTradingDays } from "#src/fund/market/add-trading-days.ts";
import { NO_IDEAL_PORTFOLIO } from "../finish-day.ts";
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
export const reminder = "[scripted] check the quarterly filings";
/** The view that the scripted cases rest on. */
export const heldView = "new-markets";
export const draftMinutes = (date: string) =>
  `[scripted] draft minutes of ${date}`;
export const finalMinutes = (date: string) => `[scripted] minutes of ${date}`;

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
 * Day 1, runner process 1: the PM writes a draft of the minutes and a file
 * in its own folder. It writes a view, and a second one that it drops, and
 * has a case refused that rests on a view it does not hold. It writes a
 * case that rests on the held view, with a bear case, and places a buy that
 * opens at once. It then tries three buys that the server refuses: one with
 * no case, one of a new stock whose case has no bear case, and one above
 * the purchase limit. It sets a reminder for the next day. Told that the
 * session has no ideal portfolio, it stops on a scripted stop.
 *
 * Day 1, runner process 2: the session resumes. The PM answers the bear
 * case, buys the second stock, and tries a buy that the server refuses for
 * the limit on one main risk. It cancels one order, writes the ideal
 * portfolio, settles each difference with an order, writes a cash view and
 * the minutes, so the day ends with no reminder.
 *
 * Day 2: the PM reads its reminder and the file it kept, and writes no
 * ideal portfolio. Told so, it writes one and stops there. Told then that
 * the differences are not settled, it does nothing, so the day ends with
 * them unsettled and without minutes.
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
      chain: [
        {
          step: "[scripted] The companies spend more on research each year.",
          evidence: "[scripted] Their annual reports, research spending line.",
          kind: "fact",
        },
        {
          step: "[scripted] The new products reach buyers that the old ones never did.",
          evidence: "[scripted] Early orders from new kinds of customers.",
          kind: "judgement",
        },
        {
          step: "[scripted] The new revenue comes at the old margins.",
          evidence: "[scripted] Past launches kept their margins.",
          kind: "judgement",
        },
      ],
      weakestLink: {
        step: 3,
        why: "[scripted] New markets often start at lower prices.",
      },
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
    tool("write_case", {
      symbol,
      decision: "own",
      marketBelieves: `[scripted] The market believes ${symbol}'s growth has peaked.`,
      whyWrong:
        "[scripted] The market gets step 2 of the view wrong: its new products are not in the forecasts yet.",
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
      rationale: "[scripted] a first position",
    });

  const writeIdeal = (tool: Tool) =>
    tool("write_ideal_portfolio", {
      items: [
        { symbol: "AAPL", weight: 0.2 },
        { symbol: "MSFT", weight: 0.2 },
      ],
      rationale:
        "[scripted] Both stocks follow from the one view that new products open new markets.",
    });

  async function playPm(prompt: string, tool: Tool): Promise<string> {
    const { processIndex, day, turns } = now();
    const date = dates[day];
    const turn = turns.length;
    const writeMinutes = (text: string) =>
      tool("bash", {
        command: bashIn(
          folders.files,
          writeCommand(`minutes/${dates[0]}.md`, text),
        ),
      });

    if (processIndex === PROCESS.day1Cut && turn === 1) {
      answers.set("d1-opening", prompt);
      await writeMinutes(draftMinutes(date));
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
      await aCase(tool, "MSFT", date, false);
      answers.set("refused-no-bear-case", await buy(tool, "MSFT", 2, date));
      answers.set("refused-purchase-limit", await buy(tool, "AAPL", 200, date));
      await tool("set_reminder", { dueOn: dates[1], body: reminder });
      return "[note-pm-d1-1] AAPL is bought; MSFT waits for its bear case.";
    }
    if (processIndex === PROCESS.day1Cut && turn === 2) {
      answers.set("d1-told", prompt);
      throw new ScriptedStop("stopped before the ideal portfolio");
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
      answers.set(
        "orders-before",
        await tool("get_orders", { status: ["open"] }),
      );
      answers.set("ideal-d1", await writeIdeal(tool));
      answers.set(
        "orders-after",
        await tool("get_orders", { status: ["open"] }),
      );
      answers.set(
        "resolved",
        await tool("resolve_differences", {
          resolutions: [
            {
              symbol: "AAPL",
              orderId: firstId(answers.get("order-aapl") ?? ""),
            },
            {
              symbol: "MSFT",
              orderId: firstId(answers.get("order-msft") ?? ""),
            },
          ],
        }),
      );
      await tool("write_cash_view", {
        view: "[scripted] The two buys fill within a week at their limits; until then the cash waits for them.",
        checkOn: addDays(date, 7),
      });
      await writeMinutes(finalMinutes(date));
      return "[note-pm-d1-2] The ideal portfolio is written and settled.";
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
      return "[note-pm-d2-1] A quiet day.";
    }
    if (processIndex === PROCESS.day2 && prompt.includes(NO_IDEAL_PORTFOLIO)) {
      answers.set("d2-told", prompt);
      await writeIdeal(tool);
      return "[note-pm-d2-2] Nothing changes today.";
    }
    if (processIndex === PROCESS.day2 && turn === 3) {
      answers.set("d2-differences", prompt);
      return "[note-pm-d2-3] The differences wait for tomorrow.";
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
