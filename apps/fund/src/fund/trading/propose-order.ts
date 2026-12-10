import { runTransaction } from "@tuja/server-db/run-transaction";
import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { requireRole } from "../agents/require-role.ts";
import { instruments, orders } from "../fund-schema.ts";
import { addDays } from "../ledger/add-days.ts";
import { priceWindowStart } from "../ledger/price-window-start.ts";
import { unknownSymbols } from "../market/ensure-prices.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import { getCloses } from "../market/get-closes.ts";
import { instrumentFor } from "../market/instrument-for.ts";
import { livePricesOf } from "../market/live-prices-of.ts";
import type { MarketProvider } from "../market/types.ts";
import { checkOrder, type OrderTerms } from "../orders/check-order.ts";
import { loadOrderBook } from "../orders/load-order-book.ts";
import { ServerError, requireDay, requireText } from "../server-error.ts";
import { lockOpenTeamSession } from "../team-sessions/lock-team-session.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";
import type { Instrument, Order, Agent } from "../types.ts";

export interface ProposeOrderInput {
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
  /** Where a buy's price comes from. */
  provider: MarketProvider;
  now?: Date;
}

/** Denies an order that breaks the user's hard rules on its first day. The message says the order was not `done`, such as proposed or approved. */
export async function requireHardRules(
  tx: FundDb,
  terms: OrderTerms,
  done: string,
): Promise<void> {
  const check = checkOrder(
    terms,
    await loadOrderBook(tx, {
      asOf: terms.placedFor,
      side: terms.side,
      symbol: terms.symbol,
    }),
  );
  if (!check.ok) {
    throw new ServerError(
      409,
      "hard_rule",
      `The order breaks the fund's rules, so it was not ${done}. ${check.breaches.map((b) => b.message).join(" ")}`,
      { breaches: check.breaches },
    );
  }
}

function sourceUnavailable(symbol: string, error: unknown): ServerError {
  return new ServerError(
    502,
    "source_unavailable",
    `The market data source did not answer for ${symbol} (${error instanceof Error ? error.message : String(error)}), and no data for ${symbol} is stored. Try again in a moment.`,
  );
}

/**
 * Denies a buy of a symbol that the market data source has no price for.
 * When the fund has no instrument for the symbol yet, it returns the
 * instrument to store with the order. When the database has no close of the
 * stock (the fund does not hold it, or first bought it today), it takes the
 * price from the source (`livePricesOf`) and does not store it.
 */
async function requirePrice(
  db: FundDb,
  {
    symbol,
    provider,
    now,
  }: { symbol: string; provider: MarketProvider; now: Date },
): Promise<Instrument | null> {
  const today = exchangeDate(now, MARKET_TIME_ZONE);
  const known = (
    await db
      .select({ symbol: instruments.symbol })
      .from(instruments)
      .where(eq(instruments.symbol, symbol))
  ).at(0);
  let instrument: Instrument | null = null;
  if (!known) {
    const profile = await provider.profile(symbol).catch((error: unknown) => {
      throw sourceUnavailable(symbol, error);
    });
    if (profile === null) throw unknownSymbols([symbol]);
    instrument = { symbol, kind: "stock", ...profile };
  }
  const range = { before: addDays(today, 1), tradingDays: 1 };
  let bars = (await getCloses(db, [symbol], range)).get(symbol) ?? [];
  if (bars.length === 0) {
    const fetched = await livePricesOf(provider)({
      symbol,
      from: priceWindowStart(today),
      now,
    }).catch((error: unknown) => {
      throw sourceUnavailable(symbol, error);
    });
    if (fetched !== null) {
      bars =
        (
          await getCloses(db, [symbol], range, new Map([[symbol, fetched]]))
        ).get(symbol) ?? [];
    }
  }
  if (bars.length === 0) {
    throw new ServerError(
      409,
      "no_price",
      `The market data source gives no price for ${symbol}, so the fund cannot buy it. Check the symbol: use the Yahoo form, such as BRK-B.`,
    );
  }
  return instrument;
}

/** The checks of a proposal that need no data. */
function readProposal(input: Omit<ProposeOrderInput, "provider">) {
  requireRole(input.pm, "pm", "propose an order");
  const unfilledPlan = requireText(
    input.unfilledPlan,
    "plan for the case that the price is not reached",
  );
  const rationale = requireText(input.rationale, "rationale");
  requireDay(input.validUntil, "last day of the order (validUntil)");
  return { unfilledPlan, rationale, now: input.now ?? new Date() };
}

/**
 * The part of `proposeOrder` that fetches data, and runs outside a
 * transaction. For a buy it checks the price (`requirePrice`) and returns
 * the instrument to store with the order when the fund has none for the
 * symbol. Before it fetches, it denies a proposal that fails a check that
 * needs no data.
 */
export async function fetchOrderPrice(
  db: FundDb,
  input: ProposeOrderInput,
): Promise<Instrument | null> {
  const { now } = readProposal(input);
  if (input.side !== "buy") return null;
  return requirePrice(db, {
    symbol: input.symbol,
    provider: input.provider,
    now,
  });
}

/**
 * The PM proposes a limit order in an open team session. The order's first
 * day is the New York date on which it is proposed. A buy needs a price for
 * its symbol from the market data source, and every order must pass the
 * user's hard rules. After that the order cannot change: to change it, the
 * PM cancels it and proposes a new one. It opens when the risk officer
 * approves it.
 */
export async function proposeOrder(
  db: FundDb,
  input: ProposeOrderInput,
): Promise<Order> {
  const proposal = { ...input, now: input.now ?? new Date() };
  const instrument = await fetchOrderPrice(db, proposal);
  return proposeFetchedOrder(db, proposal, instrument);
}

/** The part of `proposeOrder` that runs after `fetchOrderPrice`. It fetches nothing, so it can run inside a transaction. */
export async function proposeFetchedOrder(
  db: FundDb,
  input: Omit<ProposeOrderInput, "provider">,
  instrument: Instrument | null,
): Promise<Order> {
  const { unfilledPlan, rationale, now } = readProposal(input);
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
    await requireHardRules(tx, terms, "proposed");
    await instrumentFor(tx, input.symbol);
    const [row] = await tx
      .insert(orders)
      .values({
        teamSessionId: teamSession.id,
        ...terms,
        unfilledPlan,
        rationale,
        status: "proposed",
      })
      .returning();
    return row;
  });
}
