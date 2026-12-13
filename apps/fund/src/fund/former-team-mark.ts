import { boolean } from "drizzle-orm/pg-core";

/**
 * True for what the former team left: every row that existed when the fund
 * moved to one portfolio manager. No agent reads it, and the investor's pages
 * still show it.
 */
export function formerTeamMark() {
  return boolean("archived").notNull().default(false);
}
