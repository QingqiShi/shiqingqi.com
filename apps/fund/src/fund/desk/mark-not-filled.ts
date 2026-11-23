import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { journalEntries, orders } from "../fund-schema.ts";
import { journalText } from "../journal/journal-text.ts";
import type { ReportLanguage } from "../journal/say-in.ts";
import { statusAfterCheck } from "../orders/status-after-check.ts";
import type { Order } from "../types.ts";

/**
 * Records that an open order, read with `for update`, did not fill in any
 * session through `through`, or through its last day when that is earlier,
 * and writes one journal entry with its plan for an unfilled order. The
 * owner's answer expires the order once it is checked through its last day.
 * With `unrecorded`, no one answered before the meeting, so the sessions
 * count as not filled and the meeting expires the order if its last day
 * has passed. A fill that the owner records later for one of those days
 * takes the place of the line. Returns the checked date, or null when
 * nothing moved forward.
 */
export async function markNotFilled(
  tx: FundDb,
  order: Order,
  through: string,
  {
    language,
    now,
    unrecorded = false,
  }: { language: ReportLanguage; now: Date; unrecorded?: boolean },
): Promise<{ checked: string; status: Order["status"] } | null> {
  const text = journalText(language);
  const checked = through > order.validUntil ? order.validUntil : through;
  if (order.checkedThrough !== null && checked <= order.checkedThrough) {
    return null;
  }
  const status = unrecorded ? order.status : statusAfterCheck(order, checked);
  const expired = status === "expired";
  await tx
    .update(orders)
    .set({
      checkedThrough: checked,
      status,
      ...(expired
        ? {
            resolvedAt: now,
            statusNote: text.say(
              `Expired: no fill through ${checked}.`,
              `到期：截至 ${checked} 未成交。`,
            ),
          }
        : {}),
    })
    .where(eq(orders.id, order.id));

  const plan = `**${text.unfilledPlan}**\n\n${order.unfilledPlan}`;
  await tx.insert(journalEntries).values({
    meetingId: null,
    date: checked,
    symbol: order.symbol,
    kind: expired ? "expired" : "not_filled",
    orderId: order.id,
    summary: unrecorded
      ? text.notRecorded(order, checked)
      : expired
        ? text.expired(order)
        : text.notFilled(order, checked),
    rationale: unrecorded
      ? `${text.notRecordedNote(checked)}\n\n${plan}`
      : plan,
  });
  return { checked, status };
}
