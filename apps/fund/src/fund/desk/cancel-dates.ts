import { and, desc, eq, inArray } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { tradeLogEntries, teamSessions } from "../fund-schema.ts";
import type { Order } from "../types.ts";

/**
 * The date of each order's cancel by the PM, by order id: the date of its
 * line in the trade log, else, for a line that is gone, the date of the
 * session that cancelled it. An order that no one cancelled is left out.
 * The order may still have been working at the broker that day, so its
 * last possible fill is on that date.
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
