import { runTransaction } from "@tuja/server-db/run-transaction";
import type { FundDb } from "#src/db/types.ts";
import { requireRole } from "../agents/require-role.ts";
import { instruments, orders, tradeLogEntries } from "../fund-schema.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import { instrumentFor } from "../market/instrument-for.ts";
import { latestClose } from "../market/latest-close.ts";
import type { MarketProvider } from "../market/types.ts";
import {
  checkOrder,
  type Breach,
  type OrderTerms,
} from "../orders/check-order.ts";
import { checkPurchase } from "../orders/check-purchase.ts";
import { formatShares } from "../orders/format-price.ts";
import { loadOrderBook } from "../orders/load-order-book.ts";
import { loadPurchaseBook } from "../orders/load-purchase-book.ts";
import { WITHHELD_LINE } from "../runner/book-amounts-shown.ts";
import { ServerError, requireDay, requireText } from "../server-error.ts";
import { lockOpenTeamSession } from "../team-sessions/lock-team-session.ts";
import type { ReportLanguage } from "../trade-log/say-in.ts";
import { tradeLogText } from "../trade-log/trade-log-text.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";
import type { Instrument, Order, Agent } from "../types.ts";

export interface PlaceOrderInput {
  pm: Pick<Agent, "id" | "role">;
  teamSessionId: string;
  symbol: string;
  side: Order["side"];
  quantity: number;
  /** USD per share. */
  limitPrice: number;
  validUntil: string;
  unfilledPlan: string;
  rationale: string;
  /** False until this session's ideal portfolio is written: a denial then gives no number of shares or value that the fund holds. */
  holdingsShown?: boolean;
  language?: ReportLanguage;
  /** Where a buy's price comes from. */
  provider: MarketProvider;
  now?: Date;
}

/** A breach that gives no number of shares the fund holds. */
function withheldBreach(breach: Breach, terms: OrderTerms): Breach {
  return breach.code === "shares_not_sellable"
    ? {
        code: breach.code,
        message: `The fund cannot sell ${formatShares(terms.quantity)} shares of ${terms.symbol} on ${terms.placedFor}: fewer of its shares can be sold that day, after the minimum holding period and the other open sells. ${WITHHELD_LINE}`,
      }
    : breach;
}

/**
 * Denies an order that fails a check on `terms.placedFor`: the hard rules
 * (`checkOrder`) for every order, and the purchase checks
 * (`checkPurchase`) for a buy. When `holdingsShown` is false, no message
 * gives a number of shares or a value that the fund holds.
 */
async function requireChecks(
  tx: FundDb,
  terms: OrderTerms,
  holdingsShown: boolean,
): Promise<void> {
  const book = await loadOrderBook(tx, {
    asOf: terms.placedFor,
    side: terms.side,
    symbol: terms.symbol,
  });
  const hard = checkOrder(terms, book);
  const breaches = [
    ...(hard.ok
      ? []
      : holdingsShown
        ? hard.breaches
        : hard.breaches.map((breach) => withheldBreach(breach, terms))),
    ...(terms.side === "buy" &&
    Number.isInteger(terms.quantity) &&
    terms.quantity > 0 &&
    Number.isFinite(terms.limitPrice) &&
    terms.limitPrice > 0
      ? checkPurchase(
          terms,
          await loadPurchaseBook(tx, {
            today: terms.placedFor,
            symbols: [terms.symbol],
            openOrders: book.orders,
          }),
          { shown: holdingsShown, withheldLine: WITHHELD_LINE },
        )
      : []),
  ];
  if (breaches.length > 0) {
    throw new ServerError(
      409,
      "order_check",
      `The order was not placed. ${breaches.map((b) => b.message).join(" ")}`,
      { breaches },
    );
  }
}

/** The checks of an order that need no data. */
function readOrder(input: Omit<PlaceOrderInput, "provider">) {
  requireRole(input.pm, "pm", "place an order");
  const unfilledPlan = requireText(
    input.unfilledPlan,
    "plan for the case that the price is not reached",
  );
  const rationale = requireText(input.rationale, "rationale");
  requireDay(input.validUntil, "last day of the order (validUntil)");
  return { unfilledPlan, rationale, now: input.now ?? new Date() };
}

/**
 * The part of `placeOrder` that fetches data, and runs outside a
 * transaction. For a buy it checks the price (`latestClose`), which also
 * stores the latest close that the checks value the fund at, and returns
 * the instrument to store with the order when the fund has none for the
 * symbol. Before it fetches, it denies an order that fails a check that
 * needs no data.
 */
export async function fetchOrderPrice(
  db: FundDb,
  input: PlaceOrderInput,
): Promise<Instrument | null> {
  const { now } = readOrder(input);
  if (input.side !== "buy") return null;
  const latest = await latestClose(db, {
    symbol: input.symbol,
    provider: input.provider,
    now,
  });
  return latest.instrument;
}

/**
 * The PM places a limit order in an open team session. The order's first
 * day is the New York date on which it is placed. A buy needs a price for
 * its symbol from the market data source. Every order must pass the hard
 * rules, and a buy the purchase checks too, all in one transaction with the
 * book. An order that passes opens at once and goes to the trading desk,
 * and the trade log records it. After that the order cannot change: to
 * change it, the PM cancels it and places a new one.
 */
export async function placeOrder(
  db: FundDb,
  input: PlaceOrderInput,
): Promise<Order> {
  const placing = { ...input, now: input.now ?? new Date() };
  const instrument = await fetchOrderPrice(db, placing);
  return placeFetchedOrder(db, placing, instrument);
}

/** The part of `placeOrder` that runs after `fetchOrderPrice`. It fetches nothing, so it can run inside a transaction. */
export async function placeFetchedOrder(
  db: FundDb,
  input: Omit<PlaceOrderInput, "provider">,
  instrument: Instrument | null,
): Promise<Order> {
  const { unfilledPlan, rationale, now } = readOrder(input);
  const words = tradeLogText(input.language ?? "zh");
  return runTransaction(db, async (tx) => {
    const teamSession = await lockOpenTeamSession(tx, input.teamSessionId);
    if (instrument !== null) {
      await tx.insert(instruments).values(instrument).onConflictDoNothing();
    }
    const terms = {
      symbol: input.symbol,
      side: input.side,
      quantity: input.quantity,
      limitPrice: input.limitPrice,
      placedFor: exchangeDate(now, MARKET_TIME_ZONE),
      validUntil: input.validUntil,
    };
    await requireChecks(tx, terms, input.holdingsShown ?? true);
    await instrumentFor(tx, input.symbol);
    const [row] = await tx
      .insert(orders)
      .values({
        teamSessionId: teamSession.id,
        ...terms,
        unfilledPlan,
        rationale,
        status: "open",
      })
      .returning();
    await tx.insert(tradeLogEntries).values({
      teamSessionId: teamSession.id,
      date: terms.placedFor,
      symbol: row.symbol,
      kind: row.side,
      orderId: row.id,
      summary: words.placed(row),
      rationale: [
        rationale,
        `**${words.unfilledPlan}**\n\n${unfilledPlan}`,
      ].join("\n\n"),
    });
    return row;
  });
}
