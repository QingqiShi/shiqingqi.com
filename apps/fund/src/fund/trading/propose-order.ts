import { runTransaction } from "@tuja/server-db/run-transaction";
import type { FundDb } from "#src/db/types.ts";
import { orders } from "../fund-schema.ts";
import { MARKET_TIME_ZONE } from "../guardrails.ts";
import { addDays } from "../ledger/add-days.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import { getBars } from "../market/get-bars.ts";
import { instrumentFor } from "../market/instrument-for.ts";
import { pricesForRead } from "../market/prices-for-read.ts";
import type { MarketProvider } from "../market/types.ts";
import { lockOpenMeeting } from "../meetings/lock-meeting.ts";
import { checkOrder, type OrderTerms } from "../orders/check-order.ts";
import { loadOrderBook } from "../orders/load-order-book.ts";
import { PlatformError, requireDay, requireText } from "../platform-error.ts";
import { requireRole } from "../seats/require-role.ts";
import type { Order, Seat } from "../types.ts";

export interface ProposeOrderInput {
  pm: Pick<Seat, "id" | "role">;
  meetingId: string;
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

/** Refuses an order that breaks the owner's hard rules on its first day, saying what keeps it from being `done`. */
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
    throw new PlatformError(
      409,
      "hard_rule",
      `The order breaks the fund's rules, so it was not ${done}. ${check.breaches.map((b) => b.message).join(" ")}`,
      { breaches: check.breaches },
    );
  }
}

/**
 * Refuses a buy of a symbol that the market data source gives no price
 * for. It fetches the price first, and makes the symbol an instrument of
 * the fund when it is not one yet.
 */
async function requirePrice(
  db: FundDb,
  {
    symbol,
    provider,
    now,
  }: { symbol: string; provider: MarketProvider; now: Date },
): Promise<void> {
  const before = addDays(exchangeDate(now, MARKET_TIME_ZONE), 1);
  await pricesForRead(db, { provider, now, wants: [{ symbol, before }] });
  const bars = (await getBars(db, [symbol], { before, sessions: 1 })).get(
    symbol,
  );
  if (bars === undefined || bars.length === 0) {
    throw new PlatformError(
      409,
      "no_price",
      `The market data source gives no price for ${symbol}, so the fund cannot buy it. Check the symbol: use the Yahoo form, such as BRK-B.`,
    );
  }
}

/**
 * The PM proposes a limit order in an open session. Its first day is the
 * New York date on which it is proposed. A buy needs a price of its symbol
 * from the market data source, and every order must pass the owner's hard
 * rules. The order is then fixed: a change is a cancellation and a new
 * proposal. It goes live when the risk officer approves it.
 */
export async function proposeOrder(
  db: FundDb,
  input: ProposeOrderInput,
): Promise<Order> {
  requireRole(input.pm, "pm", "propose an order");
  const unfilledPlan = requireText(
    input.unfilledPlan,
    "plan for the case that the price is not reached",
  );
  const rationale = requireText(input.rationale, "rationale");
  requireDay(input.validUntil, "last day of the order (validUntil)");
  const now = input.now ?? new Date();
  if (input.side === "buy") {
    await requirePrice(db, {
      symbol: input.symbol,
      provider: input.provider,
      now,
    });
  }
  return runTransaction(db, async (tx) => {
    const meeting = await lockOpenMeeting(tx, input.meetingId);
    await instrumentFor(tx, input.symbol);
    const terms = {
      symbol: input.symbol,
      side: input.side,
      quantity: input.quantity,
      limitPrice: input.limitPrice,
      placedFor: exchangeDate(now, MARKET_TIME_ZONE),
      validUntil: input.validUntil,
    };
    await requireHardRules(tx, terms, "proposed");
    const [row] = await tx
      .insert(orders)
      .values({
        meetingId: meeting.id,
        ...terms,
        unfilledPlan,
        rationale,
        status: "proposed",
      })
      .returning();
    return row;
  });
}
