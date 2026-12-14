import { z } from "zod";
import { CASH_VIEW_ABOVE_PCT } from "#src/fund/runner/runner-tool-inputs.ts";
import type { ServerClient } from "./server-client.ts";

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
      daysCounted: z.number(),
      yearlyReturnToCoverPct: z.number().nullable(),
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
  proposedOrders: z.array(
    z.object({
      id: z.string(),
      symbol: z.string(),
      side: z.string(),
      limitPrice: z.number(),
      validUntil: z.string(),
    }),
  ),
  previousSessionBegan: z.string().nullable(),
  moves: z
    .object({
      fromClose: z.string(),
      toClose: z.string(),
      sp500Pct: z.number().nullable(),
      stocks: z.array(
        z.object({
          symbol: z.string(),
          decision: z.string(),
          movePct: z.number(),
        }),
      ),
    })
    .nullable(),
  heldViews: z.array(z.object({ name: z.string(), confidence: z.number() })),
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
  cashViewsDue: z.array(
    z.object({ id: z.string(), writtenOn: z.string(), checkOn: z.string() }),
  ),
  orders: z.object({
    filled: z.array(changedOrder),
    cancelled: z.array(changedOrder),
    expired: z.array(changedOrder),
  }),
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

function usd(amount: number): string {
  return amount.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function signed(value: number): string {
  return `${value > 0 ? "+" : ""}${value.toFixed(1)}`;
}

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

function spendingSpan(daysCounted: number): string {
  if (daysCounted === 1) return "on the fund's first day";
  if (daysCounted > 1 && daysCounted < 30)
    return `over the fund's first ${String(daysCounted)} days`;
  return "over the last 30 days";
}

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
    `Spending: USD ${usd(spending.thisMonthUsd)} this month and USD ${usd(spending.last30DaysUsd)} ${spendingSpan(spending.daysCounted)}.${spending.yearlyReturnToCoverPct === null ? "" : ` Paying for it at that rate takes a yearly return of ${spending.yearlyReturnToCoverPct.toFixed(1)}%.`}`,
    passed.stocks.length === 0
      ? "Passed-on stocks: none yet."
      : `Passed-on stocks: ${String(passed.beatSp500)} of ${String(passed.stocks.length)} beat the S&P 500 since the team passed on them${beaters.length === 0 ? "." : `: ${listed(beaters, (stock) => `${stock.symbol} by ${(stock.beatSp500ByPct ?? 0).toFixed(1)} points`, "get_scoreboard")}.`}`,
    `Scores overdue: ${overdue.length === 0 ? "none" : overdue.join(" and ")}.`,
    `Purchase limit for one stock: ${String(purchaseLimit.limitPct)}% of the net value, from a hit rate of ${purchaseLimit.hitRate.toFixed(2)} (${String(purchaseLimit.hits)} of ${String(purchaseLimit.judged)} confident cases to own a stock closed at or above the base price on the base date).`,
  ];
}

/** The views held now, by name, each with its confidence. */
export function viewsLine(facts: OpeningFacts): string {
  return facts.heldViews.length === 0
    ? "Views held (get_views): none yet."
    : `Views held (get_views): ${facts.heldViews.map((view) => `${view.name} (confidence ${(view.confidence * 100).toFixed(0)}%)`).join(", ")}.`;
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
          `Moves of the stocks with a case, from the close of ${moves.fromClose} to the close of ${moves.toClose} (the S&P 500 ${pct(moves.sp500Pct)}): ${moves.stocks.map((stock) => `${stock.symbol} ${pct(stock.movePct)} (${stock.decision})`).join(", ")}.`,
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
    ...(facts.cashViewsDue.length === 0
      ? []
      : [
          `Cash views to score with score_cash_view: ${listed(facts.cashViewsDue, (due) => `written on ${due.writtenOn}, check on ${due.checkOn} (${due.id})`, "get_cash_views")}.`,
        ]),
    ...orderLine("Orders with a fill recorded", orders.filled),
    ...orderLine("Orders cancelled or withdrawn", orders.cancelled),
    ...orderLine("Orders expired", orders.expired),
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

/**
 * What is left from before the current way of working: the holdings with no
 * case, and the orders still waiting for a sign-off that no one gives now.
 * Empty when there is neither.
 */
export function leftOpenLines(facts: OpeningFacts): string[] {
  return [
    ...(facts.uncasedHoldings.length === 0
      ? []
      : [
          `The fund holds stocks that have no case: ${facts.uncasedHoldings.join(", ")}. Before you write the ideal portfolio, research each afresh with the researcher sub-agent and write its case from what it finds, with write_case. The files of the team that ran the fund before you are not available to you.`,
        ]),
    ...(facts.proposedOrders.length === 0
      ? []
      : [
          `Orders proposed while orders still needed the risk officer's sign-off: ${listed(facts.proposedOrders, (order) => `${order.side} ${order.symbol} at a limit of $${String(order.limitPrice)}, until ${order.validUntil} (${order.id})`, "get_orders")}. No one signs orders now, so these will never open. Cancel each with cancel_order. To keep one, place it again with place_order.`,
        ]),
  ];
}

export const SESSION_WORK = `This session's work is to answer one question: if the fund were all cash today, what portfolio would you build? Start from your views and cases: form views first if you hold none. Check that each view and case you would build the answer from still holds today: that the facts it rests on are still true, and whether recent news touches a step of its reasoning. Where one no longer holds as written, or a view's signal has come due, write a new version with write_view or write_case. Then write the answer from the cases with write_ideal_portfolio. Until you do, the tools leave out the fund's current shares, values and weights in each stock. Then call resolve_differences, and settle each difference between that portfolio and the fund's, either with an order or with a reason and a date. If cash will be above ${String(CASH_VIEW_ABOVE_PCT)}% of the net asset value, write a cash view with the date to check it (write_cash_view). Score each case, view and cash view whose date has arrived (score_case, score_view, score_cash_view).`;
