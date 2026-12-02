import { desc } from "drizzle-orm";
import "server-only";
import type { FundDb } from "#src/db/types.ts";
import { meetings, startReports } from "../fund-schema.ts";
import { loadOrdersStamp } from "./load-live-record.ts";

/**
 * A string that changes when the team gives the Desk something new to show:
 * a session begins, carries on or ends, one of the latest session's orders
 * changes, or a start fails.
 */
export async function loadDeskStamp(db: FundDb): Promise<string> {
  const [latest, report] = await Promise.all([
    db
      .select({ id: meetings.id, status: meetings.status })
      .from(meetings)
      .orderBy(desc(meetings.openedAt), desc(meetings.id))
      .limit(1)
      .then((rows) => rows.at(0)),
    db
      .select({ id: startReports.id })
      .from(startReports)
      .orderBy(desc(startReports.reportedAt), desc(startReports.id))
      .limit(1)
      .then((rows) => rows.at(0)),
  ]);
  return [
    latest?.id ?? "",
    latest?.status ?? "",
    latest === undefined ? "" : await loadOrdersStamp(db, latest.id),
    report?.id ?? "",
  ].join("|");
}
