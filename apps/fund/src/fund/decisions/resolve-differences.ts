import { runTransaction } from "@tuja/server-db/run-transaction";
import { eq, inArray } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { requireRole } from "../agents/require-role.ts";
import { getBook } from "../book/get-book.ts";
import { orders } from "../fund-schema.ts";
import { addDays } from "../ledger/add-days.ts";
import { latestClose } from "../market/latest-close.ts";
import type { MarketProvider } from "../market/types.ts";
import { ServerError, requireText } from "../server-error.ts";
import { lockOpenTeamSession } from "../team-sessions/lock-team-session.ts";
import type { Agent } from "../types.ts";
import {
  idealPortfolios,
  type Difference,
  type IdealItem,
  type Resolution,
} from "./decisions-schema.ts";
import { requireAfter } from "./require-after.ts";
import { weightGaps, type WeightGap } from "./weight-gaps.ts";

/** One difference settled by the portfolio manager, as the tool takes it. */
export interface ResolutionInput {
  symbol: string;
  orderId?: string;
  reason?: string;
  reviewBy?: string;
}

/** Checks that a resolution is either an order or a reason with a date after today. */
function readResolution(
  given: ResolutionInput,
  symbol: string,
  today: string,
): Resolution {
  const reasonGiven =
    given.reason !== undefined || given.reviewBy !== undefined;
  if (given.orderId !== undefined && !reasonGiven) {
    return { kind: "order", orderId: given.orderId };
  }
  if (given.orderId === undefined && reasonGiven) {
    return {
      kind: "reason",
      reason: requireText(given.reason ?? "", `reason for ${symbol}`),
      reviewBy: requireAfter(
        given.reviewBy ?? "",
        today,
        `reviewBy date of ${symbol}`,
      ),
    };
  }
  throw new ServerError(
    400,
    "invalid_resolution",
    `Settle ${symbol} either with orderId, or with reason and reviewBy, not both and not neither.`,
  );
}

interface ResolveInput {
  resolver: Pick<Agent, "id" | "role">;
  teamSessionId: string;
  resolutions: ResolutionInput[];
  today: string;
  /** From `fetchIdealPrices`. */
  idealPrices: ReadonlyMap<string, number>;
}

/**
 * The latest close of each stock in this session's ideal portfolio, for
 * `resolveDifferences`. A stock whose close cannot be had is left out.
 */
export async function fetchIdealPrices(
  db: FundDb,
  {
    teamSessionId,
    provider,
    now,
  }: { teamSessionId: string; provider: MarketProvider; now: Date },
): Promise<Map<string, number>> {
  const ideal = (
    await db
      .select({ items: idealPortfolios.items })
      .from(idealPortfolios)
      .where(eq(idealPortfolios.teamSessionId, teamSessionId))
  ).at(0);
  const prices = new Map<string, number>();
  for (const { symbol } of ideal?.items ?? []) {
    const latest = await latestClose(db, { symbol, provider, now }).catch(
      () => null,
    );
    if (latest !== null) prices.set(symbol, latest.close);
  }
  return prices;
}

/** The book at the latest close: its net asset value, and each stock's weight in it and price. */
async function bookWeights(db: FundDb, today: string) {
  const book = await getBook(db, { date: addDays(today, 1), asOf: today });
  const held = book.positions.filter((position) => position.quantity > 0);
  return {
    nav: book.nav,
    weights: (book.nav <= 0 ? [] : held).map((position): IdealItem => ({
      symbol: position.symbol,
      weight: position.marketValue / book.nav,
    })),
    prices: new Map(
      held.map((position) => [
        position.symbol,
        position.marketValue / position.quantity,
      ]),
    ),
  };
}

function gapLine(gap: WeightGap): string {
  return `${gap.symbol} (now ${(gap.currentWeight * 100).toFixed(1)}%, ideal ${(gap.idealWeight * 100).toFixed(1)}%)`;
}

/**
 * Settles every difference between this session's ideal portfolio and the
 * book. The server works out the differences: every stock in the ideal
 * portfolio or in the book whose weights differ by at least one share. Each needs one resolution: an order for the
 * stock that was proposed or cancelled in this session, or a reason with a
 * date after today by which it is acted on or looked at again. The
 * differences are stored once.
 */
export async function resolveDifferences(
  db: FundDb,
  input: ResolveInput,
): Promise<Difference[]> {
  requireRole(input.resolver, "pm", "settle the differences");
  return runTransaction(db, (tx) => storeDifferences(tx, input));
}

async function storeDifferences(
  db: FundDb,
  { teamSessionId, resolutions, today, idealPrices }: ResolveInput,
): Promise<Difference[]> {
  await lockOpenTeamSession(db, teamSessionId);
  const ideal = (
    await db
      .select()
      .from(idealPortfolios)
      .where(eq(idealPortfolios.teamSessionId, teamSessionId))
  ).at(0);
  if (ideal === undefined) {
    throw new ServerError(
      409,
      "no_ideal_portfolio",
      "This session has no ideal portfolio yet. Write it first with write_ideal_portfolio.",
    );
  }
  if (ideal.differences !== null) {
    throw new ServerError(
      409,
      "already_resolved",
      "The differences of this session's ideal portfolio are already settled, and they are settled once.",
      { differences: ideal.differences },
    );
  }
  const book = await bookWeights(db, today);
  const gaps = weightGaps(ideal.items, book.weights, {
    nav: book.nav,
    priceOf: (symbol) => book.prices.get(symbol) ?? idealPrices.get(symbol),
  });
  const bySymbol = new Map<string, Resolution>();
  for (const given of resolutions) {
    const symbol = given.symbol.trim().toUpperCase();
    if (bySymbol.has(symbol)) {
      throw new ServerError(
        400,
        "repeated_symbol",
        `${symbol} has more than one resolution. Give each difference one.`,
      );
    }
    bySymbol.set(symbol, readResolution(given, symbol, today));
  }
  const missing = gaps.filter((gap) => !bySymbol.has(gap.symbol));
  const extra = [...bySymbol.keys()].filter(
    (symbol) => !gaps.some((gap) => gap.symbol === symbol),
  );
  if (missing.length > 0 || extra.length > 0) {
    throw new ServerError(
      409,
      "differences_unresolved",
      [
        `The differences are every stock in the ideal portfolio or in the book: ${gaps.map(gapLine).join("; ")}.`,
        missing.length === 0
          ? ""
          : `These have no resolution: ${missing.map((gap) => gap.symbol).join(", ")}.`,
        extra.length === 0
          ? ""
          : `These are not differences: ${extra.join(", ")}.`,
        "Send a resolution for each difference and for nothing else.",
      ]
        .filter(Boolean)
        .join(" "),
      { differences: gaps },
    );
  }
  const orderIds = [...bySymbol.values()].flatMap((given) =>
    given.kind === "order" ? [given.orderId] : [],
  );
  const sessionOrders = new Map(
    (orderIds.length === 0
      ? []
      : await db
          .select({
            id: orders.id,
            symbol: orders.symbol,
            teamSessionId: orders.teamSessionId,
            cancelInTeamSessionId: orders.cancelInTeamSessionId,
          })
          .from(orders)
          .where(inArray(orders.id, orderIds))
    ).map((order) => [order.id, order]),
  );
  const differences = gaps.map((gap): Difference => {
    const resolution = bySymbol.get(gap.symbol);
    if (resolution === undefined) {
      throw new Error(`No resolution of ${gap.symbol}.`);
    }
    if (resolution.kind === "order") {
      const order = sessionOrders.get(resolution.orderId);
      if (
        order === undefined ||
        order.symbol !== gap.symbol ||
        (order.teamSessionId !== teamSessionId &&
          order.cancelInTeamSessionId !== teamSessionId)
      ) {
        throw new ServerError(
          409,
          "not_this_sessions_order",
          `The order ${resolution.orderId} is not an order for ${gap.symbol} that was proposed or cancelled in this session.`,
        );
      }
    }
    return { ...gap, resolution };
  });
  await db
    .update(idealPortfolios)
    .set({ differences })
    .where(eq(idealPortfolios.id, ideal.id));
  return differences;
}
