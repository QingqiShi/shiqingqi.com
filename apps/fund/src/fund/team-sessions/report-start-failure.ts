import type { FundDb } from "#src/db/types.ts";
import { startReports } from "../fund-schema.ts";
import { requireText } from "../server-error.ts";

/** Stores the runner's report that a start made no session. */
export async function reportStartFailure(
  db: FundDb,
  { reason, now = new Date() }: { reason: string; now?: Date },
): Promise<{ id: string }> {
  const [row] = await db
    .insert(startReports)
    .values({ reportedAt: now, reason: requireText(reason, "reason") })
    .returning({ id: startReports.id });
  return row;
}
