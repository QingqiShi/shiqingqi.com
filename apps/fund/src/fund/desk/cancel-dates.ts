import { and, desc, eq, inArray } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { tradeLogEntries, teamSessions } from "../fund-schema.ts";
import type { Order } from "../types.ts";

/**
 * Maps each order's id to the date the PM cancelled it. The date comes from
 * the order's `cancel_order` trade log entry, or from the team session that
 * cancelled it when that entry is gone. Orders that the PM did not cancel are
 * left out. The order may still have been working at the broker on that
 * date, so a fill dated that day can still be recorded.
 */
export async function cancelDates(
  db: Pick<FundDb, "select">,
  cancelled: readonly Pick<Order, "id" | "cancelInTeamSessionId">[],
): Promise<Map<string, string>> {
  const withCancel = cancelled.filter(
    (order) => order.cancelInTeamSessionId !== null,
  );
  if (withCancel.length === 0) return new Map();
  const lines = await db
    .select({ orderId: tradeLogEntries.orderId, date: tradeLogEntries.date })
    .from(tradeLogEntries)
    .where(
      and(
        eq(tradeLogEntries.kind, "cancel_order"),
        inArray(
          tradeLogEntries.orderId,
          withCancel.map((order) => order.id),
        ),
      ),
    )
    .orderBy(desc(tradeLogEntries.createdAt));
  const sessions = await db
    .select({ id: teamSessions.id, date: teamSessions.date })
    .from(teamSessions)
    .where(
      inArray(
        teamSessions.id,
        withCancel.flatMap((order) =>
          order.cancelInTeamSessionId === null
            ? []
            : [order.cancelInTeamSessionId],
        ),
      ),
    );
  const sessionDate = new Map(sessions.map((row) => [row.id, row.date]));
  const dates = new Map<string, string>();
  for (const line of lines) {
    if (line.orderId !== null && !dates.has(line.orderId)) {
      dates.set(line.orderId, line.date);
    }
  }
  for (const order of withCancel) {
    const date =
      order.cancelInTeamSessionId === null
        ? undefined
        : sessionDate.get(order.cancelInTeamSessionId);
    if (!dates.has(order.id) && date !== undefined) dates.set(order.id, date);
  }
  return dates;
}
