import { z } from "zod";
import {
  CASH_VIEW_ABOVE_PCT,
  MARKET_VIEW,
} from "#src/fund/runner/runner-tool-inputs.ts";
import { longInstant } from "./long-instant.ts";
import type { ServerClient } from "./server-client.ts";
import { signed } from "./signed.ts";
import { usd } from "./usd.ts";

const span = z.object({
  from: z.string(),
  fundPct: z.number().nullable(),
  sp500Pct: z.number().nullable(),
  differencePct: z.number().nullable(),
});
const tally = z.object({
  right: z.number(),
  wrong: z.number(),
  overdue: z.number(),
});
const plannedSession = z.object({
  id: z.string(),
  startAt: z.string(),
  reason: z.string(),
});
const changedOrder = z.object({
  symbol: z.string(),
  side: z.string(),
  status: z.string(),
});

const openingSchema = z.object({
  scoreboard: z.object({
    fund: z
      .object({
        startedOn: z.string(),
        asOfClose: z.string().nullable(),
        netValue: z.number(),
        sinceStart: span,
        last30Days: span.nullable(),
        investedPct: z.number(),
        cashPct: z.number(),
        costOfCash: z.object({
          usd: z.number(),
          pctOfNetValue: z.number().nullable(),
        }),
      })
      .nullable(),
    passed: z.object({
      stocks: z.array(
        z.object({
          symbol: z.string(),
          beatSp500ByPct: z.number().nullable(),
        }),
      ),
      beatSp500: z.number(),
    }),
    spending: z.object({
      thisMonthUsd: z.number(),
      last30DaysUsd: z.number(),
    }),
    judgement: z.object({ cases: tally, cashViews: tally }),
    purchaseLimit: z.object({
      limitPct: z.number(),
      hitRate: z.number(),
      judged: z.number(),
      hits: z.number(),
    }),
  }),
  uncasedHoldings: z.array(z.string()),
  previousSessionBegan: z.string().nullable(),
  moves: z
    .object({
      fromClose: z.string(),
      toClose: z.string(),
      sp500Pct: z.number().nullable(),
      stocks: z.array(
        z.object({
          symbol: z.string(),
          held: z.boolean(),
          decision: z.string().nullable(),
          movePct: z.number(),
        }),
      ),
    })
    .nullable(),
  heldViews: z.array(
    z.object({
      name: z.string(),
      confidence: z.number(),
      hasMap: z.boolean(),
    }),
  ),
  openQuestions: z.array(
    z.object({
      id: z.string(),
      symbol: z.string().nullable(),
      view: z.string().nullable(),
      question: z.string(),
      openedOn: z.string(),
      findingsOn: z.string().nullable(),
    }),
  ),
  viewsDue: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      version: z.number(),
      checkOn: z.string(),
    }),
  ),
  signalsDue: z.array(
    z.object({ name: z.string(), signal: z.string(), checkBy: z.string() }),
  ),
  proofDue: z.array(
    z.object({
      id: z.string(),
      symbol: z.string(),
      version: z.number(),
      proofBy: z.string(),
    }),
  ),
  wrongIfDue: z.array(
    z.object({
      symbol: z.string(),
      condition: z.string(),
      checkBy: z.string(),
    }),
  ),
  waitingForDue: z.array(
    z.object({
      symbol: z.string(),
      condition: z.string(),
      checkBy: z.string(),
    }),
  ),
  cashViewsDue: z.array(
    z.object({ id: z.string(), writtenOn: z.string(), checkOn: z.string() }),
  ),
  orders: z.object({
    filled: z.array(changedOrder),
    cancelled: z.array(changedOrder),
    expired: z.array(changedOrder),
  }),
  plannedSince: z.array(plannedSession).default([]),
  plannedCancelled: z.array(plannedSession).default([]),
  plannedSessions: z.array(plannedSession).default([]),
  investorNotes: z.number(),
  deskNotes: z.number(),
  dueReminders: z.number(),
  unconfirmedSplits: z.number(),
});
export type OpeningFacts = z.infer<typeof openingSchema>;

/** Reads what the portfolio manager's first message is made of (`session_opening`). */
export async function loadOpeningFacts(
  server: Pick<ServerClient, "must">,
  pmId: string,
): Promise<OpeningFacts> {
  return openingSchema.parse(await server.must("session_opening", {}, pmId));
}

/** The most items of one kind that the message lists; the rest are counted. */
const LISTED = 10;

function pct(value: number | null): string {
  return value === null ? "not known yet" : `${signed(value)}%`;
}

function listed<T>(
  items: readonly T[],
  line: (item: T) => string,
  tool: string,
): string {
  const shown = items.slice(0, LISTED).map(line).join("; ");
  return items.length > LISTED
    ? `${shown}; and ${String(items.length - LISTED)} more (${tool})`
    : shown;
}

export const GOAL =
  "The fund's goal is a return after its running costs far above the S&P 500's. A return close to the index's is not enough: once the costs are paid, it falls behind the index.";

function returnLine(label: string, period: z.infer<typeof span>): string {
  return `${label} (from ${period.from}): the fund ${pct(period.fundPct)}, the S&P 500 ${pct(period.sp500Pct)}${period.differencePct === null ? "" : `, a difference of ${signed(period.differencePct)} points`}.`;
}

/** The scoreboard in a few lines, with no weight of any stock. */
export function scoreboardLines(
  scoreboard: OpeningFacts["scoreboard"],
): string[] {
  const { fund, passed, spending, judgement, purchaseLimit } = scoreboard;
  const beaters = passed.stocks.filter(
    (stock) => (stock.beatSp500ByPct ?? 0) > 0,
  );
  const overdue = [
    judgement.cases.overdue > 0
      ? `${String(judgement.cases.overdue)} case version${judgement.cases.overdue === 1 ? "" : "s"}`
      : "",
    judgement.cashViews.overdue > 0
      ? `${String(judgement.cashViews.overdue)} cash view${judgement.cashViews.overdue === 1 ? "" : "s"}`
      : "",
  ].filter(Boolean);
  return [
    ...(fund === null
      ? [
          "The fund has not started yet: its record starts at the current team's first session, measured from the close before it.",
        ]
      : [
          returnLine("Return after costs since the start", fund.sinceStart),
          ...(fund.last30Days === null
            ? []
            : [returnLine("Over the last 30 days", fund.last30Days)]),
          `${fund.asOfClose === null ? "Now" : `At the close of ${fund.asOfClose}`}: ${fund.investedPct.toFixed(1)}% invested and ${fund.cashPct.toFixed(1)}% in cash, of a net value of USD ${usd(fund.netValue)}.`,
          `What cash cost against the S&P 500 since the start: USD ${usd(fund.costOfCash.usd)}${fund.costOfCash.pctOfNetValue === null ? "" : `, ${fund.costOfCash.pctOfNetValue.toFixed(1)}% of the net value`}.${fund.costOfCash.usd < 0 ? " It is negative because the index fell while the fund held cash, so the cash saved money." : ""}`,
        ]),
    `Spending: USD ${usd(spending.thisMonthUsd)} this month and USD ${usd(spending.last30DaysUsd)} over the last 30 days.`,
    passed.stocks.length === 0
      ? "Passed-on stocks: none yet."
      : `Passed-on stocks: ${String(passed.beatSp500)} of ${String(passed.stocks.length)} beat the S&P 500 since the team passed on them${beaters.length === 0 ? "." : `: ${listed(beaters, (stock) => `${stock.symbol} by ${(stock.beatSp500ByPct ?? 0).toFixed(1)} points`, "get_scoreboard")}.`}`,
    `Scores overdue: ${overdue.length === 0 ? "none" : overdue.join(" and ")}.`,
    `Purchase limit for one stock: ${String(purchaseLimit.limitPct)}% of the net value, from a hit rate of ${purchaseLimit.hitRate.toFixed(2)} (${String(purchaseLimit.hits)} of ${String(purchaseLimit.judged)} confident cases to own a stock closed at or above the upside price on the upside date).`,
  ];
}

/** The views held now, by name, each with its confidence; then whether the view of the whole market is missing, and which views have no map. */
export function viewsLine({ heldViews }: OpeningFacts): string {
  const unmapped = heldViews.filter((view) => !view.hasMap);
  return [
    heldViews.length === 0
      ? "Views held (get_views): none yet."
      : `Views held (get_views): ${heldViews.map((view) => `${view.name} (confidence ${(view.confidence * 100).toFixed(0)}%)`).join(", ")}.`,
    ...(heldViews.some((view) => view.name === MARKET_VIEW)
      ? []
      : [
          `No view of the whole market, named ${MARKET_VIEW}, is held: its place on the site is empty.`,
        ]),
    ...(unmapped.length === 0
      ? []
      : [
          `Views from before a view had a map, which the site shows as one straight line: ${unmapped.map((view) => view.name).join(", ")}.`,
        ]),
  ].join("\n");
}

/** The questions that the portfolio manager opened and has not closed, the oldest first. */
export function questionsLine({ openQuestions }: OpeningFacts): string {
  if (openQuestions.length === 0) {
    return "Open questions (get_questions): none.";
  }
  const lines = openQuestions
    .slice(0, LISTED)
    .map(
      ({ id, symbol, view, question, openedOn, findingsOn }) =>
        `- ${symbol ?? `the view ${view ?? ""}`}: ${question} (opened on ${openedOn}, ${findingsOn === null ? "no findings yet" : `findings last written on ${findingsOn}`}; ${id})`,
    );
  const rest = openQuestions.length - lines.length;
  return [
    "Open questions, the oldest first (get_questions):",
    ...lines,
    ...(rest > 0 ? [`- and ${String(rest)} more`] : []),
  ].join("\n");
}

/** The planned sessions that still wait to start, the earliest first. Undefined when there are none. */
export function plannedLine({
  plannedSessions,
}: OpeningFacts): string | undefined {
  return plannedSessions.length === 0
    ? undefined
    : [
        "Extra sessions that you planned and that have not started yet, the earliest first (get_status):",
        ...plannedSessions.map(
          ({ id, startAt, reason }) =>
            `- ${longInstant(new Date(startAt))}: ${reason} (${id})`,
        ),
      ].join("\n");
}

/** What changed since the previous session began, with no shares, values or weights. */
export function changeLines(facts: OpeningFacts): string[] {
  const { moves, orders } = facts;
  const orderLine = (label: string, list: OpeningFacts["orders"]["filled"]) =>
    list.length === 0
      ? []
      : [
          `${label}: ${listed(list, (order) => `${order.symbol} ${order.side} (now ${order.status})`, "get_orders")} (get_orders).`,
        ];
  const counted = (n: number, line: string) => (n > 0 ? [line] : []);
  return [
    ...(moves === null || moves.stocks.length === 0
      ? []
      : [
          `Moves of the holdings and the stocks on watch, from the close of ${moves.fromClose} to the close of ${moves.toClose} (the S&P 500 ${pct(moves.sp500Pct)}): ${moves.stocks.map((stock) => `${stock.symbol} ${pct(stock.movePct)} (${stock.held ? "held, " : ""}${stock.decision ?? "no case"})`).join(", ")}.`,
        ]),
    ...(facts.viewsDue.length === 0
      ? []
      : [
          `View check dates arrived, to score with score_view: ${listed(facts.viewsDue, (due) => `${due.name} version ${String(due.version)}, check on ${due.checkOn} (${due.id})`, "get_views")}.`,
        ]),
    ...(facts.signalsDue.length === 0
      ? []
      : [
          `Signals of views due to check: ${listed(facts.signalsDue, (due) => `${due.name}, "${due.signal}" by ${due.checkBy}`, "get_views")}.`,
        ]),
    ...(facts.proofDue.length === 0
      ? []
      : [
          `Proof dates arrived, to score with score_case: ${listed(facts.proofDue, (due) => `${due.symbol} version ${String(due.version)}, proof by ${due.proofBy} (${due.id})`, "get_cases")}.`,
        ]),
    ...(facts.wrongIfDue.length === 0
      ? []
      : [
          `Wrong-if conditions due to check: ${listed(facts.wrongIfDue, (due) => `${due.symbol}, "${due.condition}" by ${due.checkBy}`, "get_cases")}.`,
        ]),
    ...(facts.waitingForDue.length === 0
      ? []
      : [
          `Waiting-for conditions of stocks on watch due to check: ${listed(facts.waitingForDue, (due) => `${due.symbol}, "${due.condition}" by ${due.checkBy}`, "get_cases")}.`,
        ]),
    ...(facts.cashViewsDue.length === 0
      ? []
      : [
          `Cash views to score with score_cash_view: ${listed(facts.cashViewsDue, (due) => `written on ${due.writtenOn}, check on ${due.checkOn} (${due.id})`, "get_cash_views")}.`,
        ]),
    ...orderLine("Orders with a fill recorded", orders.filled),
    ...orderLine("Orders cancelled", orders.cancelled),
    ...orderLine("Orders expired", orders.expired),
    ...(facts.plannedSince.length === 0
      ? []
      : [
          `Extra sessions that you planned and whose time has come: ${facts.plannedSince.map(({ startAt, reason }) => `"${reason}" on ${longInstant(new Date(startAt))}`).join("; ")}.`,
        ]),
    ...(facts.plannedCancelled.length === 0
      ? []
      : [
          `Extra sessions that you planned and the investor cancelled: ${facts.plannedCancelled.map(({ startAt, reason }) => `"${reason}", planned for ${longInstant(new Date(startAt))}`).join("; ")}.`,
        ]),
    ...counted(
      facts.investorNotes,
      `Notes from the investor: ${String(facts.investorNotes)} (get_investor_notes).`,
    ),
    ...counted(
      facts.dueReminders,
      `Reminders due: ${String(facts.dueReminders)} (get_reminders).`,
    ),
    ...counted(
      facts.deskNotes,
      `Notes from the trading desk: ${String(facts.deskNotes)} (get_orders).`,
    ),
    ...counted(
      facts.unconfirmedSplits,
      `Splits to confirm, not yet applied to the holdings: ${String(facts.unconfirmedSplits)} (get_status).`,
    ),
  ];
}

/** What is left from before the current way of working: the holdings with no case. Empty when there are none. */
export function leftOpenLines(facts: OpeningFacts): string[] {
  return [
    ...(facts.uncasedHoldings.length === 0
      ? []
      : [
          `The fund holds stocks that have no case: ${facts.uncasedHoldings.join(", ")}. Before you decide on them, research each afresh with the researcher sub-agent and write its case from what it finds. The files of the team that ran the fund before you are not available to you.`,
        ]),
  ];
}

export const SESSION_WORK = `Start from your views and cases: form views first if you hold none. Read what is new on each holding and on each stock on watch, and check that its case and each view you hold still hold today: that the facts they rest on are still true, and whether recent news touches a step of the reasoning. Where one no longer holds as written, or a view's signal has come due, write a new version with write_view, write_own_case, write_watch_case or write_pass_case. Then work on the open question that matters most to a decision: write what you find with update_question, or close it with close_question. Go through both lists of the fund's screen in its file, and research the stocks that could earn a return far above the market's. For a stock on it that you passed on, check whether your reason still holds, and research the stock only when it does not. Then compare each holding with the best candidates by their cases, and place or cancel orders where a judgement has changed or a gap is large enough. If cash will be above ${String(CASH_VIEW_ABOVE_PCT)}% of the net asset value and no cash view has a check date from today on, write one with the date to check it (write_cash_view). Score each case to own, view and cash view whose date has arrived (score_case, score_view, score_cash_view).`;
