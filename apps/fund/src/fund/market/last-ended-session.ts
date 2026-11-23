import { MARKET_TIME_ZONE } from "../guardrails.ts";
import { addDays } from "../ledger/add-days.ts";
import { addSessions } from "./add-sessions.ts";
import { exchangeDate } from "./exchange-date.ts";
import { sessionEnded } from "./session-ended.ts";

/** The last session that is over at `now`. */
export function lastEndedSession(now: Date): string {
  const today = exchangeDate(now, MARKET_TIME_ZONE);
  const latest = sessionEnded(today, now) ? today : addDays(today, -1);
  return addSessions(addDays(latest, 1), -1);
}
