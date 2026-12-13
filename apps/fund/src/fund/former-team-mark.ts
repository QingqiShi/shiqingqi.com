import { boolean } from "drizzle-orm/pg-core";

/**
 * The migration that last marked every row as the former team's. The runner
 * moves its local copies aside once for each such migration.
 */
export const FORMER_TEAM_CUTOVER = "0018_former_team_notes";

/**
 * True for what the former team left: every row that existed when the
 * migration `FORMER_TEAM_CUTOVER` ran, or the earlier `0017_former_team_archive`.
 * No agent reads it, and the investor's pages still show it.
 */
export function formerTeamMark() {
  return boolean("archived").notNull().default(false);
}
