import { runTransaction } from "@tuja/server-db/run-transaction";
import type { FundDb } from "#src/db/types.ts";
import { requireRole } from "../agents/require-role.ts";
import { instruments, orders } from "../fund-schema.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import { instrumentFor } from "../market/instrument-for.ts";
import { latestClose } from "../market/latest-close.ts";
import type { MarketProvider } from "../market/types.ts";
import {
  checkOrder,
  type Breach,
  type OrderTerms,
} from "../orders/check-order.ts";
import { formatShares } from "../orders/format-price.ts";
import { loadOrderBook } from "../orders/load-order-book.ts";
import { WITHHELD_LINE } from "../runner/book-amounts-shown.ts";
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
  /** False until this session's ideal portfolio is written: a denial then gives no number of shares the fund holds. */
  holdingsShown?: boolean;
  /** Where a buy's price comes from. */
  provider: MarketProvider;
  now?: Date;
}

/** A breach that gives no number of shares the fund holds. */
function withheldBreach(breach: Breach, terms: OrderTerms): Breach {
  return breach.code === "shares_not_sellable"
    ? {
        code: breach.code,
        message: `The fund cannot sell ${formatShares(terms.quantity)} shares of ${terms.symbol} on ${terms.placedFor}: fewer of its shares can be sold that day, after the minimum holding period and the other sells that are open or wait for a sign-off. ${WITHHELD_LINE}`,
      }
    : breach;
}

/**
 * Denies an order that breaks the user's hard rules on its first day. The
 * message says the order was not `done`, such as proposed or approved. When
 * `holdingsShown` is false, it gives no number of shares the fund holds.
 */
export async function requireHardRules(
  tx: FundDb,
  terms: OrderTerms,
  done: string,
  holdingsShown = true,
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
    const breaches = holdingsShown
      ? check.breaches
      : check.breaches.map((breach) => withheldBreach(breach, terms));
    throw new ServerError(
      409,
      "hard_rule",
      `The order breaks the fund's rules, so it was not ${done}. ${breaches.map((b) => b.message).join(" ")}`,
      { breaches },
    );
  }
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
 * transaction. For a buy it checks the price (`latestClose`) and returns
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
  const latest = await latestClose(db, {
    symbol: input.symbol,
    provider: input.provider,
    now,
  });
  return latest.instrument;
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
    await requireHardRules(tx, terms, "proposed", input.holdingsShown);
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
