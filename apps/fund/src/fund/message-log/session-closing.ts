import type { TeamSession } from "../types.ts";
import { isEmptyBody } from "./empty-body.ts";
import { unsolvedAtEnd } from "./unsolved-at-end.ts";

/**
 * What the investor reads about how a closed team session ended: the
 * minutes, or else the portfolio manager's closing summary, or else that the
 * portfolio manager could not work. Null while the session runs or is
 * interrupted, and when the session left none of these.
 */
export type SessionClosing =
  { kind: "text"; text: string } | { kind: "couldNotWork" } | null;

/**
 * The closing summary is the portfolio manager's last note in the session,
 * which the runner stores from what it wrote at the end of its turn. When
 * that note is the runner's placeholder for no text, there is no summary: an
 * earlier note does not sum up the session. When the portfolio manager could
 * not work at the end, its last note is from before the failure, so it is not
 * a summary either.
 */
export function sessionClosing(
  session: Pick<TeamSession, "status" | "minutes">,
  {
    entries,
    pm,
    lastNote,
  }: {
    /** The session's `unsolved` and `resumed` entries, in message log order. */
    entries: Parameters<typeof unsolvedAtEnd>[0];
    pm: string | undefined;
    /** The portfolio manager's last note in the session; null when it wrote none. */
    lastNote: string | null;
  },
): SessionClosing {
  if (session.status !== "closed") return null;
  if (session.minutes !== null) return { kind: "text", text: session.minutes };
  if (unsolvedAtEnd(entries).some(({ agentId }) => agentId === pm)) {
    return { kind: "couldNotWork" };
  }
  return lastNote === null || isEmptyBody(lastNote)
    ? null
    : { kind: "text", text: lastNote };
}
