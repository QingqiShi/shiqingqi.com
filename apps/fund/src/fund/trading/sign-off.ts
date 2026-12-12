import { runTransaction } from "@tuja/server-db/run-transaction";
import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { requireRole } from "../agents/require-role.ts";
import { tradeLogEntries, orders } from "../fund-schema.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import { termsNow } from "../orders/terms-now.ts";
import { ServerError, requireText } from "../server-error.ts";
import { lockOpenTeamSession } from "../team-sessions/lock-team-session.ts";
import type { ReportLanguage } from "../trade-log/say-in.ts";
import { tradeLogText } from "../trade-log/trade-log-text.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";
import type { Order, Agent } from "../types.ts";
import { lockOrder, requireWaiting } from "./lock-order.ts";
import { requireHardRules } from "./propose-order.ts";

/**
 * The risk officer signs off a proposed order, once, in any team session
 * while the order waits. The sign-off applies to the order as proposed, and
 * the order cannot change after that. An approval opens the order (`open`)
 * at once, with today's New York date as its first day. It therefore checks
 * the user's hard rules again on that date, as a proposal does, because
 * cash and shares may have changed since. A veto ends the order. Each
 * decision goes into the trade log when it is made, dated today.
 */
export async function signOff(
  db: FundDb,
  {
    risk,
    teamSessionId,
    orderId,
    verdict,
    note,
    language = "zh",
    now = new Date(),
    holdingsShown = true,
  }: {
    risk: Pick<Agent, "id" | "role">;
    teamSessionId: string;
    orderId: string;
    verdict: "approve" | "veto";
    note: string;
    language?: ReportLanguage;
    now?: Date;
    /** False until this session's ideal portfolio is written: a denial then gives no number of shares the fund holds. */
    holdingsShown?: boolean;
  },
): Promise<Order> {
  requireRole(risk, "risk", "sign off an order");
  const text =
    verdict === "veto"
      ? requireText(note, "note that says why the order is vetoed")
      : note.trim();
  const words = tradeLogText(language);
  const today = exchangeDate(now, MARKET_TIME_ZONE);
  return runTransaction(db, async (tx) => {
    await lockOpenTeamSession(tx, teamSessionId);
    const stored = await lockOrder(tx, orderId);
    const terms = await termsNow(tx, stored);
    const order = { ...stored, ...terms };
    if (order.signedBy !== null) {
      throw new ServerError(
        409,
        "already_signed",
        `${order.signedBy} already signed this order (${order.signoffVerdict ?? ""}). A sign-off is given once; to change the order, the portfolio manager cancels it and proposes a new one.`,
      );
    }
    requireWaiting(order, today);
    if (verdict === "approve") {
      await requireHardRules(
        tx,
        {
          id: order.id,
          symbol: order.symbol,
          side: order.side,
          quantity: order.quantity,
          limitPrice: order.limitPrice,
          placedFor: today,
          validUntil: order.validUntil,
        },
        "approved: it still waits, and the portfolio manager can withdraw it and propose a new one",
        holdingsShown,
      );
    }
    const signoffNote = text === "" ? null : text;
    const [row] = await tx
      .update(orders)
      .set({
        signedBy: risk.id,
        signedAt: now,
        signoffVerdict: verdict,
        signoffNote,
        ...(verdict === "veto"
          ? { status: "vetoed", resolvedAt: now }
          : { status: "open", placedFor: today }),
      })
      .where(eq(orders.id, orderId))
      .returning();
    await tx.insert(tradeLogEntries).values(
      verdict === "veto"
        ? {
            teamSessionId,
            date: today,
            symbol: order.symbol,
            kind: "vetoed",
            orderId: order.id,
            summary: words.vetoed(order),
            rationale: [
              `**${words.signOff}**\n\n${text}`,
              `**${words.whyPlaced}**\n\n${order.rationale}`,
            ].join("\n\n"),
          }
        : {
            teamSessionId,
            date: today,
            symbol: order.symbol,
            kind: order.side,
            orderId: order.id,
            summary: words.placed(order),
            rationale: [
              order.rationale,
              `**${words.unfilledPlan}**\n\n${order.unfilledPlan}`,
              signoffNote === null
                ? ""
                : `**${words.signOff}** (${risk.id})\n\n${signoffNote}`,
            ]
              .filter(Boolean)
              .join("\n\n"),
          },
    );
    return { ...row, ...terms };
  });
}
