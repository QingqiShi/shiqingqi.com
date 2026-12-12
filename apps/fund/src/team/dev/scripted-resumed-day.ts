import { addDays } from "#src/fund/ledger/add-days.ts";
import { didNotSpeak, handsLine, everyoneHeardLine } from "../meeting-rules.ts";
import { RESUME_LINE } from "../run-team-session.ts";
import type { ScriptedProcess } from "./scripted-agents.ts";
import type { ScriptedTool } from "./scripted-first-day.ts";
import {
  againstAnalyst,
  consumer,
  ideaAnalyst,
  industrials,
  otherAnalyst,
  pm,
  risk,
  SIGN_OFF_RESULT,
} from "./scripted-team.ts";

/** The first id in a tool answer, which is the order's own when the answer is an order. */
function firstId(text: string): string | undefined {
  return /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/.exec(
    text,
  )?.[0];
}

/**
 * The PM's turns in the second runner process of the third day, in order.
 * Each has the text of the prompt that starts it (`on`) and the turn to play.
 * First comes a meeting that has to wait for an analyst and its report. It
 * includes a sign-off, and the PM ends it. Then comes a sign-off outside a
 * meeting. Last is a second meeting, which ends when the PM has nothing more
 * to say.
 */
export function scriptedResumedDay({
  answers,
  flags,
  wrote,
  heard,
  until,
  prompt,
  tool,
  order,
  send,
  writeMinutes,
  ordersFile,
  date,
}: {
  answers: Map<string, string>;
  flags: ScriptedProcess["flags"];
  /** True when a turn has written text with each mark and its agent's turn has ended. */
  wrote: (...marks: string[]) => boolean;
  /** True when every agent except those in `busy` was delivered the mark and is idle. */
  heard: (mark: string, ...busy: string[]) => boolean;
  until: (holds: () => boolean, what: string) => Promise<void>;
  prompt: string;
  tool: ScriptedTool;
  order: (symbol: string, limitPrice: number) => Promise<string>;
  send: (to: string, message: string) => Promise<string>;
  writeMinutes: () => Promise<string>;
  /** Reads logs/orders.json through the PM's bash tool. */
  ordersFile: () => Promise<string>;
  /** The day's date in New York. */
  date: string;
}): { on: string; play: () => Promise<string> }[] {
  const aCase = (symbol: string) =>
    tool("write_case", {
      symbol,
      decision: "own",
      marketBelieves: `[scripted] The market believes ${symbol}'s growth has peaked.`,
      whyWrong: "[scripted] Its new products are not in the forecasts yet.",
      edgeKind: "fact",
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
    });
  /** The PM's ideal portfolio, written from its cases, with each difference settled by this session's order for that stock, and a cash view. */
  const decide = async () => {
    await aCase("AAPL");
    await aCase("MSFT");
    answers.set(
      "pm-d3-orders-before",
      await tool("get_orders", { status: ["open"] }),
    );
    answers.set("pm-d3-orders-file-before", await ordersFile());
    await tool("write_ideal_portfolio", {
      items: [
        { symbol: "AAPL", weight: 0.2 },
        { symbol: "MSFT", weight: 0.2 },
      ],
      marketView:
        "[scripted] Rates are falling and the large companies keep growing.",
    });
    answers.set(
      "pm-d3-orders-after",
      await tool("get_orders", { status: ["open"] }),
    );
    answers.set("pm-d3-orders-file-after", await ordersFile());
    answers.set(
      "pm-d3-resolved",
      await tool("resolve_differences", {
        resolutions: ["AAPL", "MSFT"].map((symbol) => ({
          symbol,
          orderId: firstId(answers.get(`pm-order-${symbol}`) ?? ""),
        })),
      }),
    );
    await tool("write_cash_view", {
      view: "[scripted] The two buys fill within a week at their limits; until then the cash waits for them.",
      checkOn: addDays(date, 7),
    });
  };
  const speak = async (key: string, input: Record<string, unknown>) => {
    answers.set(key, await tool("speak", input));
  };
  return [
    {
      on: RESUME_LINE,
      play: async () => {
        answers.set("pm-resume", prompt);
        await until(() => flags.has("health-busy"), "the health analyst busy");
        await speak("speak-early", {
          message: "[say-pm-early] Let us meet.",
        });
        return "[note-pm-1] The health analyst is busy.";
      },
    },
    {
      on: "[msg-health-pm]",
      play: async () => {
        flags.add("pm-denied");
        await until(
          () => wrote("report-health-1"),
          "the health analyst's report",
        );
        await speak("speak-unread", {
          message: "[say-pm-early] Let us meet.",
        });
        return "[note-pm-2] The report is not read.";
      },
    },
    {
      on: "[report-health-1]",
      play: async () => {
        await speak("speak-1", {
          message: "[say-pm-1] Technology, present your idea.",
          next: ideaAnalyst.id,
        });
        return "[note-pm-3] I called on Technology.";
      },
    },
    {
      on: handsLine([againstAnalyst.name]),
      play: async () => {
        flags.add("pm-told-hand");
        await until(
          () => flags.has("energy-lowered"),
          "the energy analyst's hand",
        );
        return "[note-pm-4] Financials later.";
      },
    },
    {
      on: "[say-tech-1]",
      play: async () => {
        const busy = [risk.id, otherAnalyst.id];
        await until(
          () =>
            flags.has("risk-went-off") &&
            flags.has("health-went-off") &&
            wrote("note-tech-2") &&
            heard("[say-tech-1]", pm.id, ideaAnalyst.id, ...busy),
          "everyone but the two that look something up",
        );
        await speak("speak-end-busy", { end: true });
        await speak("speak-2", {
          message: "[say-pm-2] Health Care, your view of the sector?",
          next: otherAnalyst.id,
        });
        flags.add("pm-spoke-2");
        answers.set("speak-2-at", String(Date.now()));
        return "[note-pm-5] I called on Health Care.";
      },
    },
    {
      on: "[say-health-1]",
      play: async () => {
        await speak("speak-3", {
          message: "[say-pm-3] Financials, the case against.",
          next: againstAnalyst.id,
        });
        return "[note-pm-6] I called on Financials.";
      },
    },
    {
      on: "[say-fin-1]",
      play: async () => {
        await speak("speak-4", {
          message: "[say-pm-4] Industrials, anything on freight?",
          next: industrials.id,
        });
        return "[note-pm-7] I called on Industrials.";
      },
    },
    {
      on: didNotSpeak(industrials),
      play: async () => {
        flags.add("pm-told-silence");
        await until(
          () => flags.has("cons-raised") && heard("[say-pm-4]", pm.id),
          "everyone, with the consumer analyst's hand up",
        );
        await speak("speak-end-hand", { end: true });
        answers.set(
          "pm-private",
          await send(ideaAnalyst.id, "[msg-pm-private] Not at a meeting."),
        );
        answers.set("pm-order-AAPL", await order("AAPL", 100));
        await until(() => wrote("note-risk-sign"), "the sign-off");
        return "[note-pm-8] AAPL is signed.";
      },
    },
    {
      on: SIGN_OFF_RESULT,
      play: async () => {
        await speak("speak-last", {
          message: "[say-pm-last] That is all for this meeting.",
        });
        return "[note-pm-9] Closing words.";
      },
    },
    {
      on: everyoneHeardLine([consumer.name]),
      play: async () => {
        await speak("speak-end", { end: true });
        await send(
          ideaAnalyst.id,
          "[msg-pm-tech-2] Check the supply chain before we meet again.",
        );
        return "[note-pm-10] The first meeting is held.";
      },
    },
    {
      on: "[msg-tech-pm-2]",
      play: async () => {
        answers.set("pm-order-MSFT", await order("MSFT", 100));
        await until(() => wrote("report-tech-3"), "the technology report");
        return "[note-pm-11] MSFT goes to the risk officer.";
      },
    },
    {
      on: "[report-tech-3]",
      play: async () => {
        await until(() => wrote("report-risk-sign"), "the sign-off");
        return "[note-pm-12] Read.";
      },
    },
    {
      on: "[report-risk-sign]",
      play: async () => {
        await speak("speak-5", {
          message: "[say-pm-5] Second meeting: Technology, the supply chain?",
          next: ideaAnalyst.id,
        });
        return "[note-pm-13] I called on Technology.";
      },
    },
    {
      on: "[say-tech-2]",
      play: () => Promise.resolve("[note-pm-14] Nothing to add."),
    },
    {
      on: everyoneHeardLine([]),
      play: async () => {
        await decide();
        await writeMinutes();
        return "[note-pm-15] The second meeting is held.";
      },
    },
  ];
}
