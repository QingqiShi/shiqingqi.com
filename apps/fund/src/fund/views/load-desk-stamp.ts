import { desc } from "drizzle-orm";
import "server-only";
import type { FundDb } from "#src/db/types.ts";
import { teamSessions, startReports } from "../fund-schema.ts";
import { loadOrdersStamp } from "./load-live-message-log.ts";

/**
 * A string that changes when the Desk has something new to show: a team
 * session begins, resumes or ends, one of the latest team session's orders
 * changes, or a runner start fails.
 */
export async function loadDeskStamp(db: FundDb): Promise<string> {
  const [latest, report] = await Promise.all([
    db
      .select({ id: teamSessions.id, status: teamSessions.status })
      .from(teamSessions)
      .orderBy(desc(teamSessions.openedAt), desc(teamSessions.id))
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
