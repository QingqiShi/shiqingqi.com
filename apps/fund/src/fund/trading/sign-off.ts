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
 * The risk officer's sign-off of a proposed order, once, in any session
 * while it waits. It binds to the order as proposed, which cannot change
 * after. An approval opens the order (`open`) at once, from today's
 * New York date, so it checks the user's hard rules again on that date,
 * as a proposal does: cash and shares may have changed since. A veto ends
 * it. Each decision goes into the trade log when it is made, dated today.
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
  }: {
    risk: Pick<Agent, "id" | "role">;
    teamSessionId: string;
    orderId: string;
    verdict: "approve" | "veto";
    note: string;
    language?: ReportLanguage;
    now?: Date;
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
