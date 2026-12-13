import { and, asc, gte, inArray, isNull, lte } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { deskNotesSince, previousSessionBegan } from "../book/get-status.ts";
import { changePct } from "../decisions/annualised-return-pct.ts";
import {
  cashViews,
  investmentCases,
  investmentViews,
} from "../decisions/decisions-schema.ts";
import { loadCurrentViews } from "../decisions/load-current-views.ts";
import { investorNotesSince } from "../desk/get-investor-notes.ts";
import { fills, orders } from "../fund-schema.ts";
import { addDays } from "../ledger/add-days.ts";
import { priceWindowStart } from "../ledger/price-window-start.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import { getCloses } from "../market/get-closes.ts";
import { getSplits } from "../market/get-splits.ts";
import type { MarketProvider } from "../market/types.ts";
import { inUnitsNow, splitRatio } from "../orders/order-units.ts";
import { orderNow, statusNowIn } from "../orders/status-now.ts";
import { teamReminders } from "../reminders/team-reminders.ts";
import {
  loadScoreboard,
  type Scoreboard,
} from "../scoreboard/load-scoreboard.ts";
import { agentStatus } from "../trading/agent-status.ts";
import { BENCHMARK_SYMBOL, MARKET_TIME_ZONE } from "../trading-terms.ts";
import type { Order } from "../types.ts";
import { loadFundState } from "../views/load-fund-state.ts";

/** How far a stock with a current case moved between two closes, in percent. */
export interface CaseMove {
  symbol: string;
  decision: "own" | "watch" | "pass";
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

/** An order still stored as proposed, with no shares or values. */
export interface ProposedOrder {
  id: string;
  symbol: string;
  side: Order["side"];
  limitPrice: number;
  validUntil: string;
}

export interface SessionOpening {
  scoreboard: Scoreboard;
  /** The stocks the fund holds that have no case, by symbol. */
  uncasedHoldings: string[];
  /** The orders proposed before orders went straight to the trading desk, still stored as proposed and not past their last day. No one can sign them, so they never open. */
  proposedOrders: ProposedOrder[];
  /** When the previous session began; null in the team's first session. */
  previousSessionBegan: string | null;
  /** The moves of the stocks with a current case, from the last close before the day the previous session began to the latest close, the largest first. Null in the team's first session. */
  moves: {
    fromClose: string;
    toClose: string;
    sp500Pct: number | null;
    stocks: CaseMove[];
  } | null;
  /** The views held now, by name, each with its confidence. */
  heldViews: { name: string; confidence: number }[];
  /** The view versions with no outcome whose check date has arrived. */
  viewsDue: { id: string; name: string; version: number; checkOn: string }[];
  /** The signals of current held views with no outcome whose check date has arrived. */
  signalsDue: { name: string; signal: string; checkBy: string }[];
  /** The case versions with no outcome whose proof date has arrived. */
  proofDue: { id: string; symbol: string; version: number; proofBy: string }[];
  /** The conditions of current cases with no outcome whose check date has arrived. */
  wrongIfDue: { symbol: string; condition: string; checkBy: string }[];
  /** The cash views with no outcome whose check date has arrived. */
  cashViewsDue: { id: string; writtenOn: string; checkOn: string }[];
  orders: {
    /** Orders with a fill recorded since the previous session began. */
    filled: ChangedOrder[];
    /** Orders cancelled or withdrawn since then. */
    cancelled: ChangedOrder[];
    /** Orders whose last day passed since then without a full fill. */
    expired: ChangedOrder[];
  };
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
        inArray(orders.status, ["cancelled", "withdrawn"]),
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
        inArray(orders.status, ["open", "proposed"]),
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

async function caseMoves(
  db: FundDb,
  current: readonly { symbol: string; decision: CaseMove["decision"] }[],
  previousDay: string,
  today: string,
): Promise<SessionOpening["moves"]> {
  const closes = await getCloses(
    db,
    [...current.map((entry) => entry.symbol), BENCHMARK_SYMBOL],
    { before: addDays(today, 1), from: priceWindowStart(previousDay) },
  );
  const splits = await getSplits(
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
 * the scoreboard, and what changed since the previous session began. It
 * gives no shares, values or weights of the fund in any stock.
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
    proposed,
    currentViews,
    viewVersionsDue,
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
        outcome: investmentCases.outcome,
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
    db
      .select()
      .from(orders)
      .where(statusNowIn(["proposed"], today))
      .orderBy(asc(orders.symbol), asc(orders.createdAt)),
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
  ]);
  const heldViews = currentViews.filter((view) => view.status === "held");
  const current = [
    ...new Map(versions.map((version) => [version.symbol, version])).values(),
  ];
  const cased = new Set(current.map((version) => version.symbol));
  return {
    scoreboard,
    uncasedHoldings: state.portfolio.positions
      .map((position) => position.symbol)
      .filter((symbol) => !cased.has(symbol))
      .toSorted(),
    proposedOrders: proposed.map((order) => {
      const { id, symbol, side, limitPrice, validUntil } = inUnitsNow(
        order,
        [],
        state.splits,
      );
      return { id, symbol, side, limitPrice, validUntil };
    }),
    previousSessionBegan: since?.toISOString() ?? null,
    moves:
      since === undefined
        ? null
        : await caseMoves(
            db,
            current,
            exchangeDate(since, MARKET_TIME_ZONE),
            today,
          ),
    heldViews: heldViews.map(({ name, confidence }) => ({ name, confidence })),
    viewsDue: viewVersionsDue,
    signalsDue: heldViews
      .filter((view) => view.outcome === null)
      .flatMap((view) =>
        view.signals
          .filter((signal) => signal.checkBy <= today)
          .map(({ signal, checkBy }) => ({ name: view.name, signal, checkBy })),
      ),
    proofDue: versions
      .filter((version) => version.outcome === null)
      .filter((version) => version.proofBy <= today)
      .map(({ id, symbol, version, proofBy }) => ({
        id,
        symbol,
        version,
        proofBy,
      })),
    wrongIfDue: current
      .filter((version) => version.outcome === null)
      .flatMap((version) =>
        version.wrongIf.flatMap(({ condition, checkBy }) =>
          checkBy !== null && checkBy <= today
            ? [{ symbol: version.symbol, condition, checkBy }]
            : [],
        ),
      ),
    cashViewsDue: views.map((view) => ({
      id: view.id,
      writtenOn: exchangeDate(view.writtenAt, MARKET_TIME_ZONE),
      checkOn: view.checkOn,
    })),
    orders: await changedOrders(db, since, today),
    investorNotes: await investorNotesSince(db, since),
    deskNotes: await deskNotesSince(db, since),
    dueReminders: reminders.length,
    unconfirmedSplits: state.unconfirmedSplits.length,
  };
}
