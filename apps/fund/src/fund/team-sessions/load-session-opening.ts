import { and, asc, eq, gte, inArray, isNull, lte } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { deskNotesSince, previousSessionBegan } from "../book/get-status.ts";
import { changePct } from "../decisions/change-pct.ts";
import type { Confidence } from "../decisions/confidence-levels.ts";
import {
  cashViews,
  investmentCases,
  investmentViews,
  type CaseCondition,
} from "../decisions/decisions-schema.ts";
import { loadCurrentViews } from "../decisions/load-current-views.ts";
import { getInvestorNotes } from "../desk/get-investor-notes.ts";
import { fills, orders } from "../fund-schema.ts";
import { addDays } from "../ledger/add-days.ts";
import { loadPriceSplits } from "../ledger/load-price-splits.ts";
import { priceWindowStart } from "../ledger/price-window-start.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import { getCloses } from "../market/get-closes.ts";
import type { MarketProvider } from "../market/types.ts";
import { splitRatio } from "../orders/order-units.ts";
import { orderNow } from "../orders/status-now.ts";
import { loadOpenQuestions } from "../questions/load-open-questions.ts";
import { teamReminders } from "../reminders/team-reminders.ts";
import {
  loadScoreboard,
  type Scoreboard,
} from "../scoreboard/load-scoreboard.ts";
import {
  plannedSession,
  plannedSinceLastStart,
  plannedStartsInvestorCancelled,
  waitingPlannedStarts,
} from "../team-start/plan-start.ts";
import { agentStatus } from "../trading/agent-status.ts";
import { BENCHMARK_SYMBOL, MARKET_TIME_ZONE } from "../trading-terms.ts";
import type { Order } from "../types.ts";
import { loadFundState } from "../views/load-fund-state.ts";

/** How far a holding or a stock on watch moved between two closes, in percent, with whether the fund holds it and the decision of its current case; null when it has no case. */
export interface CaseMove {
  symbol: string;
  held: boolean;
  decision: "own" | "watch" | "pass" | null;
  movePct: number;
}

/** An order that changed since the previous session began, with no shares or values. */
export interface ChangedOrder {
  id: string;
  symbol: string;
  side: Order["side"];
  /** Its status now, as the agents read it. */
  status: string;
}

type PlannedSession = ReturnType<typeof plannedSession>;

export interface SessionOpening {
  scoreboard: Scoreboard;
  /** The stocks the fund holds that have no case, by symbol. */
  uncasedHoldings: string[];
  /** When the previous session began; null in the team's first session. */
  previousSessionBegan: string | null;
  /** The moves of the holdings and of the stocks whose current case is own or watch, from the last close before the day the previous session began to the latest close, the largest first. Null in the team's first session. */
  moves: {
    fromClose: string;
    toClose: string;
    sp500Pct: number | null;
    stocks: CaseMove[];
  } | null;
  /** The views held now, by name, each with its confidence and whether it has a map: a version written before views had one has a straight chain. */
  heldViews: { name: string; confidence: Confidence; hasMap: boolean }[];
  /** The open questions, the oldest first, each with the stock or the view that it is about, the day it was opened and the day its findings were last written. */
  openQuestions: {
    id: string;
    symbol: string | null;
    view: string | null;
    question: string;
    openedOn: string;
    findingsOn: string | null;
  }[];
  /** The view versions with no outcome whose check date has arrived. */
  viewsDue: { id: string; name: string; version: number; checkOn: string }[];
  /** The signals of current held views with no outcome whose check date has arrived. */
  signalsDue: { name: string; signal: string; checkBy: string }[];
  /** The versions of cases to own with no outcome whose proof date has arrived. */
  proofDue: { id: string; symbol: string; version: number; proofBy: string }[];
  /** The wrong-if conditions of current cases to own with no outcome whose check date has arrived. */
  wrongIfDue: { symbol: string; condition: string; checkBy: string }[];
  /** The waiting-for conditions of current watch cases whose check date has arrived. */
  waitingForDue: { symbol: string; condition: string; checkBy: string }[];
  /** The cash views with no outcome whose check date has arrived. */
  cashViewsDue: { id: string; writtenOn: string; checkOn: string }[];
  orders: {
    /** Orders with a fill recorded since the previous session began. */
    filled: ChangedOrder[];
    /** Orders cancelled since then. */
    cancelled: ChangedOrder[];
    /** Orders whose last day passed since then without a full fill. */
    expired: ChangedOrder[];
  };
  /** The planned sessions whose time came since the team last started before this session, the earliest first: the one that this session began for, and those that were missed. */
  plannedSince: PlannedSession[];
  /** The planned sessions that the investor cancelled since the previous session began, the earliest first. */
  plannedCancelled: PlannedSession[];
  /** The planned sessions that wait to start, the earliest first. */
  plannedSessions: PlannedSession[];
  investorNotes: number;
  deskNotes: number;
  dueReminders: number;
  unconfirmedSplits: number;
}

function changed(order: Order, today: string): ChangedOrder {
  return {
    id: order.id,
    symbol: order.symbol,
    side: order.side,
    status: agentStatus(orderNow(order, today).status),
  };
}

async function changedOrders(
  db: FundDb,
  since: Date | undefined,
  today: string,
): Promise<SessionOpening["orders"]> {
  const fillRows = await db
    .selectDistinct({ orderId: fills.orderId })
    .from(fills)
    .where(since === undefined ? undefined : gte(fills.createdAt, since));
  const filledIds = fillRows.map((row) => row.orderId);
  const filled =
    filledIds.length === 0
      ? []
      : await db
          .select()
          .from(orders)
          .where(inArray(orders.id, filledIds))
          .orderBy(asc(orders.symbol));
  const cancelled = await db
    .select()
    .from(orders)
    .where(
      and(
        eq(orders.status, "cancelled"),
        since === undefined ? undefined : gte(orders.resolvedAt, since),
      ),
    )
    .orderBy(asc(orders.symbol));
  const sinceDay =
    since === undefined ? undefined : exchangeDate(since, MARKET_TIME_ZONE);
  const lapsed = await db
    .select()
    .from(orders)
    .where(
      and(
        eq(orders.status, "open"),
        sinceDay === undefined ? undefined : gte(orders.validUntil, sinceDay),
      ),
    )
    .orderBy(asc(orders.symbol));
  return {
    filled: filled.map((order) => changed(order, today)),
    cancelled: cancelled.map((order) => changed(order, today)),
    expired: lapsed
      .filter((order) => orderNow(order, today).status === "expired")
      .map((order) => changed(order, today)),
  };
}

/** The last close dated before `day`, and the latest close. */
function closesAround(
  closes: readonly { date: string; close: number }[],
  day: string,
) {
  const before = closes.filter((close) => close.date < day).at(-1);
  const latest = closes.at(-1);
  return before === undefined || latest === undefined
    ? undefined
    : { before, latest };
}

async function stockMoves(
  db: FundDb,
  current: readonly Omit<CaseMove, "movePct">[],
  previousDay: string,
  today: string,
): Promise<SessionOpening["moves"]> {
  const closes = await getCloses(
    db,
    [...current.map((entry) => entry.symbol), BENCHMARK_SYMBOL],
    { before: addDays(today, 1), from: priceWindowStart(previousDay) },
  );
  const splits = await loadPriceSplits(
    db,
    current.map((entry) => entry.symbol),
  );
  const sp500 = closesAround(closes.get(BENCHMARK_SYMBOL) ?? [], previousDay);
  const moved = current.flatMap((entry) => {
    const around = closesAround(closes.get(entry.symbol) ?? [], previousDay);
    const movePct =
      around === undefined
        ? null
        : changePct(
            around.before.close,
            around.latest.close *
              splitRatio(
                splits,
                entry.symbol,
                around.before.date,
                around.latest.date,
              ),
          );
    return around === undefined || movePct === null
      ? []
      : [{ move: { ...entry, movePct }, around }];
  });
  const span = sp500 ?? moved.at(0)?.around;
  if (span === undefined) return null;
  const stocks = moved
    .map(({ move }) => move)
    .toSorted((a, b) => Math.abs(b.movePct) - Math.abs(a.movePct));
  return {
    fromClose: span.before.date,
    toClose: span.latest.date,
    sp500Pct:
      sp500 === undefined
        ? null
        : changePct(sp500.before.close, sp500.latest.close),
    stocks,
  };
}

/**
 * What the portfolio manager's first message in a team session is made of:
 * the scoreboard and what changed since the previous
 * session began. It gives no shares, values or weights of the fund in any
 * stock.
 */
export async function loadSessionOpening(
  db: FundDb,
  {
    teamSessionId,
    provider,
    now,
    today,
  }: {
    teamSessionId: string;
    provider: MarketProvider;
    now: Date;
    today: string;
  },
): Promise<SessionOpening> {
  const state = await loadFundState(db, { today });
  const since = await previousSessionBegan(db, teamSessionId);
  const [
    scoreboard,
    versions,
    views,
    reminders,
    currentViews,
    viewVersionsDue,
    questions,
  ] = await Promise.all([
    loadScoreboard(db, { provider, now, today, state }),
    db
      .select({
        id: investmentCases.id,
        symbol: investmentCases.symbol,
        version: investmentCases.version,
        decision: investmentCases.decision,
        proofBy: investmentCases.proofBy,
        wrongIf: investmentCases.wrongIf,
        waitingFor: investmentCases.waitingFor,
        outcome: investmentCases.outcome,
        writtenAt: investmentCases.writtenAt,
        priceAtWriting: investmentCases.priceAtWriting,
        passReason: investmentCases.passReason,
        lookAgainIf: investmentCases.lookAgainIf,
      })
      .from(investmentCases)
      .orderBy(asc(investmentCases.symbol), asc(investmentCases.version)),
    db
      .select({
        id: cashViews.id,
        writtenAt: cashViews.writtenAt,
        checkOn: cashViews.checkOn,
      })
      .from(cashViews)
      .where(and(isNull(cashViews.outcome), lte(cashViews.checkOn, today)))
      .orderBy(asc(cashViews.checkOn)),
    teamReminders(db, { today, due: true }),
    loadCurrentViews(db),
    db
      .select({
        id: investmentViews.id,
        name: investmentViews.name,
        version: investmentViews.version,
        checkOn: investmentViews.checkOn,
      })
      .from(investmentViews)
      .where(
        and(
          isNull(investmentViews.outcome),
          lte(investmentViews.checkOn, today),
        ),
      )
      .orderBy(asc(investmentViews.name), asc(investmentViews.version)),
    loadOpenQuestions(db),
  ]);
  const heldViews = currentViews.filter((view) => view.status === "held");
  const currentBySymbol = new Map(
    versions.map((version) => [version.symbol, version]),
  );
  const current = [...currentBySymbol.values()];
  const held = new Set(
    state.portfolio.positions.map((position) => position.symbol),
  );
  const followed = [
    ...new Set([
      ...held,
      ...current
        .filter((version) => version.decision !== "pass")
        .map((version) => version.symbol),
    ]),
  ].map((symbol) => ({
    symbol,
    held: held.has(symbol),
    decision: currentBySymbol.get(symbol)?.decision ?? null,
  }));
  const due = (symbol: string, conditions: CaseCondition[] | null) =>
    (conditions ?? []).flatMap(({ condition, checkBy }) =>
      checkBy !== null && checkBy <= today
        ? [{ symbol, condition, checkBy }]
        : [],
    );
  const moves =
    since === undefined
      ? null
      : await stockMoves(
          db,
          followed,
          exchangeDate(since, MARKET_TIME_ZONE),
          today,
        );
  return {
    scoreboard,
    uncasedHoldings: [...held]
      .filter((symbol) => !currentBySymbol.has(symbol))
      .toSorted(),
    previousSessionBegan: since?.toISOString() ?? null,
    moves,
    heldViews: heldViews.map(({ name, confidence, reasoning }) => ({
      name,
      confidence,
      hasMap: reasoning !== null,
    })),
    openQuestions: questions.map((row) => ({
      id: row.id,
      symbol: row.symbol,
      view: row.view,
      question: row.question,
      openedOn: exchangeDate(row.openedAt, MARKET_TIME_ZONE),
      findingsOn:
        row.findingsAt === null
          ? null
          : exchangeDate(row.findingsAt, MARKET_TIME_ZONE),
    })),
    viewsDue: viewVersionsDue,
    signalsDue: heldViews
      .filter((view) => view.outcome === null)
      .flatMap((view) =>
        view.signals
          .filter((signal) => signal.checkBy <= today)
          .map(({ signal, checkBy }) => ({ name: view.name, signal, checkBy })),
      ),
    proofDue: versions.flatMap(
      ({ id, symbol, version, decision, proofBy, outcome }) =>
        decision === "own" &&
        outcome === null &&
        proofBy !== null &&
        proofBy <= today
          ? [{ id, symbol, version, proofBy }]
          : [],
    ),
    wrongIfDue: current.flatMap((version) =>
      version.decision === "own" && version.outcome === null
        ? due(version.symbol, version.wrongIf)
        : [],
    ),
    waitingForDue: current.flatMap((version) =>
      version.decision === "watch"
        ? due(version.symbol, version.waitingFor)
        : [],
    ),
    cashViewsDue: views.map((view) => ({
      id: view.id,
      writtenOn: exchangeDate(view.writtenAt, MARKET_TIME_ZONE),
      checkOn: view.checkOn,
    })),
    orders: await changedOrders(db, since, today),
    plannedSince: (await plannedSinceLastStart(db, { teamSessionId, now })).map(
      plannedSession,
    ),
    plannedCancelled: (await plannedStartsInvestorCancelled(db, since)).map(
      plannedSession,
    ),
    plannedSessions: (await waitingPlannedStarts(db, now)).map(plannedSession),
    investorNotes: (await getInvestorNotes(db, teamSessionId)).length,
    deskNotes: await deskNotesSince(db, since),
    dueReminders: reminders.length,
    unconfirmedSplits: state.unconfirmedSplits.length,
  };
}
