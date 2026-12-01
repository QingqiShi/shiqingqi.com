import { addSessions } from "./add-sessions.ts";
import { isSession } from "./is-session.ts";

/** `date` when the market had a session on it, else the last session before it. */
export function sessionOnOrBefore(date: string): string {
  return isSession(date) ? date : addSessions(date, -1);
}
