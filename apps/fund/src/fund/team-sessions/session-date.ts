import { exchangeDate } from "../market/exchange-date.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";

/** The New York date on which a session began. */
export function sessionDate(session: { openedAt: Date }): string {
  return exchangeDate(session.openedAt, MARKET_TIME_ZONE);
}
