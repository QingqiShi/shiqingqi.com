import { and, count, eq, isNotNull, isNull, lt, type SQL } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { aheadPct, changePct, roundTenth } from "../decisions/change-pct.ts";
import { cashViews, investmentCases } from "../decisions/decisions-schema.ts";
import { loadCurrentCases } from "../decisions/load-current-cases.ts";
import { addDays } from "../ledger/add-days.ts";
import { lastOnOrBefore } from "../ledger/last-on-or-before.ts";
import { roundCents } from "../ledger/round-cents.ts";
import type { MarketProvider } from "../market/types.ts";
import { loadExpensesByDate } from "../team-expenses/load-expenses-by-date.ts";
import { netOfExpenses } from "../team-expenses/net-of-expenses.ts";
import { BENCHMARK_SYMBOL } from "../trading-terms.ts";
import { loadFundState, type FundState } from "../views/load-fund-state.ts";
import { marketToday } from "../views/market-today.ts";
import { costOfCash } from "./cost-of-cash.ts";
import { loadPurchaseLimit } from "./load-purchase-limit.ts";
import type { PurchaseLimit } from "./purchase-limit.ts";

/** The fund's return after the team's expenses and the S&P 500's over the same days, in percent. Each is null when it cannot be computed. */
export interface ReturnSpan {
  from: string;
  fundPct: number | null;
  sp500Pct: number | null;
  /** `fundPct` less `sp500Pct`, in percentage points. */
  differencePct: number | null;
}

export interface PassedStock {
  symbol: string;
  /** The day the case was written, in New York. */
  passedOn: string;
  priceWhenPassed: number;
  latestClose: number | null;
  returnPct: number | null;
  sp500Pct: number | null;
  /** `returnPct` less `sp500Pct`, in percentage points: above zero when the stock beat the index. */
  beatSp500ByPct: number | null;
}

export interface Tally {
  right: number;
  wrong: number;
  /** Records whose proof date or check date is before today and that have no outcome. */
  overdue: number;
}

export interface Scoreboard {
  date: string;
  /** Null before the fund's start (`FundStart`). */
  fund: {
    /** The date of the current team's first session. The figures are measured from the close before it. */
    startedOn: string;
    /** The date of the latest close that values the fund. */
    asOfClose: string | null;
    /** NAV less the team's expenses, in USD. */
    netValue: number;
    sinceStart: ReturnSpan;
    /** The last 30 days. Null until the fund is more than 30 days past its start, while `sinceStart` covers those days. */
    last30Days: ReturnSpan | null;
    investedPct: number;
    cashPct: number;
    /** What the cash held at each close cost against the S&P 500 since the start. Negative when it saved money. */
    costOfCash: { usd: number; pctOfNetValue: number | null };
  } | null;
  passed: {
    /** Stocks whose current case is `pass`, the one that beat the S&P 500 by most first. */
    stocks: PassedStock[];
    /** How many of `stocks` beat the S&P 500. */
    beatSp500: number;
  };
  /** The team's expenses dated from the fund's start: none before it. */
  spending: {
    thisMonthUsd: number;
    last30DaysUsd: number;
  };
  /** The versions of cases to own and the cash views, by outcome, and those overdue a score. */
  judgement: { cases: Tally; cashViews: Tally };
  purchaseLimit: PurchaseLimit;
}

type Point = FundState["history"][number];

/** The difference is taken from the rounded returns, so that the three figures agree as they are read. */
function span(
  from: string,
  fundPct: number | null,
  sp500Pct: number | null,
): ReturnSpan {
  const fund = fundPct === null ? null : roundTenth(fundPct);
  const sp500 = sp500Pct === null ? null : roundTenth(sp500Pct);
  return {
    from,
    fundPct: fund,
    sp500Pct: sp500,
    differencePct: aheadPct(fund, sp500),
  };
}

/**
 * The fund's return over the last 30 days, from the latest close 30 days
 * ago or more. Money put in or taken out over the span is taken off the end
 * value, so a deposit does not count as return. Null when that close is the
 * fund's first or there is none: the span would then be the one since the
 * start, measured from another day.
 */
function last30Days(
  closes: readonly Point[],
  now: { date: string; netValue: number; invested: number },
  sp500: readonly { date: string; close: number }[],
): ReturnSpan | null {
  const start = lastOnOrBefore(closes, addDays(now.date, -30));
  if (start === undefined || start === closes[0]) return null;
  const startValue = netOfExpenses(start.nav, start.teamExpenses);
  const fundPct =
    startValue <= 0
      ? null
      : ((now.netValue - (now.invested - start.invested)) / startValue - 1) *
        100;
  const sp500Pct = changePct(
    lastOnOrBefore(sp500, start.date)?.close,
    sp500.at(-1)?.close,
  );
  return span(start.date, fundPct, sp500Pct);
}

function fundBlock(state: FundState): Scoreboard["fund"] {
  if (state.start === null) return null;
  const sp500 = state.bars.get(BENCHMARK_SYMBOL) ?? [];
  const closeDates = new Set(sp500.map((bar) => bar.date));
  const closes = state.history.filter((point) => closeDates.has(point.date));
  const netValue = netOfExpenses(state.portfolio.nav, state.teamExpenses);
  const cost = costOfCash(closes, sp500);
  const cashPct = roundTenth(state.portfolio.cashWeightPct);
  return {
    startedOn: state.start.date,
    asOfClose: closes.at(-1)?.date ?? null,
    netValue,
    sinceStart: span(
      state.start.date,
      state.returnPct,
      state.benchmarkReturnPct,
    ),
    last30Days: last30Days(
      closes,
      {
        date: state.today,
        netValue,
        invested: state.history.at(-1)?.invested ?? 0,
      },
      sp500,
    ),
    investedPct: roundTenth(100 - cashPct),
    cashPct,
    costOfCash: {
      usd: cost,
      pctOfNetValue: netValue <= 0 ? null : roundTenth((cost / netValue) * 100),
    },
  };
}

async function tallyOf(
  db: FundDb,
  table: typeof investmentCases | typeof cashViews,
  { dueBefore, among }: { dueBefore: SQL; among?: SQL },
): Promise<Tally> {
  const [outcomes, [late]] = await Promise.all([
    db
      .select({ outcome: table.outcome, n: count() })
      .from(table)
      .where(and(among, isNotNull(table.outcome)))
      .groupBy(table.outcome),
    db
      .select({ n: count() })
      .from(table)
      .where(and(among, isNull(table.outcome), dueBefore)),
  ]);
  const of = (outcome: "right" | "wrong") =>
    outcomes.find((row) => row.outcome === outcome)?.n ?? 0;
  return { right: of("right"), wrong: of("wrong"), overdue: late.n };
}

function passedStocks(
  cases: Awaited<ReturnType<typeof loadCurrentCases>>,
): Scoreboard["passed"] {
  const stocks = cases
    .filter((entry) => entry.row.decision === "pass")
    .map((entry) => ({
      symbol: entry.row.symbol,
      passedOn: marketToday(entry.row.writtenAt),
      priceWhenPassed: entry.row.priceAtWriting,
      latestClose: entry.latest?.close ?? null,
      returnPct: entry.returnSinceWrittenPct,
      sp500Pct: entry.sp500ReturnSinceWrittenPct,
      beatSp500ByPct: aheadPct(
        entry.returnSinceWrittenPct,
        entry.sp500ReturnSinceWrittenPct,
      ),
    }))
    .toSorted(
      (a, b) =>
        (b.beatSp500ByPct ?? -Infinity) - (a.beatSp500ByPct ?? -Infinity),
    );
  return {
    stocks,
    beatSp500: stocks.filter((stock) => (stock.beatSp500ByPct ?? 0) > 0).length,
  };
}

/** How the fund and its judgements do, for the investor: the part of the scoreboard that reads no case. */
export interface Standing extends Pick<Scoreboard, "fund" | "judgement"> {
  spending: Scoreboard["spending"] & {
    /**
     * The yearly return that pays for the last 30 days' expenses at that rate, as a share of the net value; null before the start.
     * Only the investor sees it, so that the cost of research does not weigh on the portfolio manager's choice to do it.
     */
    yearlyReturnToCoverPct: number | null;
  };
}

export async function loadStanding(
  db: FundDb,
  { today, state }: { today: string; state: FundState },
): Promise<Standing> {
  const monthStart = `${today.slice(0, 7)}-01`;
  const thirtyDaysStart = addDays(today, -29);
  const spanStart = monthStart < thirtyDaysStart ? monthStart : thirtyDaysStart;
  const startedOn = state.start?.date ?? null;
  const [caseTally, cashTally, expenses] = await Promise.all([
    tallyOf(db, investmentCases, {
      dueBefore: lt(investmentCases.proofBy, today),
      among: eq(investmentCases.decision, "own"),
    }),
    tallyOf(db, cashViews, { dueBefore: lt(cashViews.checkOn, today) }),
    startedOn === null
      ? []
      : loadExpensesByDate(db, {
          from: startedOn > spanStart ? startedOn : spanStart,
          through: today,
        }),
  ]);
  const fund = fundBlock(state);
  const spentSince = (from: string) =>
    roundCents(
      expenses
        .filter((expense) => expense.date >= from)
        .reduce((total, expense) => total + expense.amountUsd, 0),
    );
  const last30DaysUsd = spentSince(thirtyDaysStart);
  return {
    fund,
    spending: {
      thisMonthUsd: spentSince(monthStart),
      last30DaysUsd,
      yearlyReturnToCoverPct:
        fund === null || fund.netValue <= 0
          ? null
          : roundTenth(((last30DaysUsd * 365) / 30 / fund.netValue) * 100),
    },
    judgement: { cases: caseTally, cashViews: cashTally },
  };
}

/**
 * Where the fund stands against its goal, a return after the team's costs
 * far above the S&P 500's: the return, the share in cash and what that cash
 * cost, the stocks the team passed on, the team's spending, the record of
 * the team's judgements, and the purchase limit for one stock that the
 * record gives. Pass `state` when the caller has loaded it already.
 */
export async function loadScoreboard(
  db: FundDb,
  {
    provider,
    now,
    today,
    state,
  }: {
    provider: MarketProvider;
    now: Date;
    today: string;
    state?: FundState;
  },
): Promise<Scoreboard> {
  const [standing, cases, limit] = await Promise.all([
    Promise.resolve(state ?? loadFundState(db, { today })).then((fundState) =>
      loadStanding(db, { today, state: fundState }),
    ),
    loadCurrentCases(db, { provider, now, today }),
    loadPurchaseLimit(db, { today }),
  ]);
  return {
    date: today,
    fund: standing.fund,
    judgement: standing.judgement,
    spending: {
      thisMonthUsd: standing.spending.thisMonthUsd,
      last30DaysUsd: standing.spending.last30DaysUsd,
    },
    passed: passedStocks(cases),
    purchaseLimit: limit,
  };
}
