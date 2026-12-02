import { runTransaction } from "@tuja/server-db/run-transaction";
import type { FundDb } from "#src/db/types.ts";
import { orders } from "../fund-schema.ts";
import { MARKET_TIME_ZONE } from "../guardrails.ts";
import { derivePortfolio } from "../ledger/derive-portfolio.ts";
import { loadLedger } from "../ledger/load-ledger.ts";
import { loadWaitingSplits } from "../ledger/load-waiting-splits.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import { getInstruments } from "../market/get-instruments.ts";
import { instrumentFor } from "../market/instrument-for.ts";
import { lockOpenMeeting } from "../meetings/lock-meeting.ts";
import { checkOrder } from "../orders/check-order.ts";
import { statusNowIn } from "../orders/status-now.ts";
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
  now?: Date;
}

/**
 * The PM proposes a limit order in an open session. Its first day is the
 * New York date on which it is proposed. It must pass the owner's hard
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
  return runTransaction(db, async (tx) => {
    const meeting = await lockOpenMeeting(tx, input.meetingId);
    await instrumentFor(tx, input.symbol);
    const placedFor = exchangeDate(input.now ?? new Date(), MARKET_TIME_ZONE);
    const book = derivePortfolio({
      ...(await loadLedger(tx)),
      asOf: placedFor,
    });
    const terms = {
      symbol: input.symbol,
      side: input.side,
      quantity: input.quantity,
      limitPrice: input.limitPrice,
      placedFor,
      validUntil: input.validUntil,
    };
    const check = checkOrder(terms, {
      cash: book.cash,
      positions: book.positions,
      instruments: await getInstruments(tx),
      waitingSplits:
        input.side === "sell"
          ? await loadWaitingSplits(tx, { asOf: placedFor })
          : [],
      orders: await tx
        .select()
        .from(orders)
        .where(statusNowIn(["open", "proposed"], placedFor)),
    });
    if (!check.ok) {
      throw new PlatformError(
        409,
        "hard_rule",
        `The order breaks the fund's rules, so it was not proposed. ${check.breaches.map((b) => b.message).join(" ")}`,
        { breaches: check.breaches },
      );
    }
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
