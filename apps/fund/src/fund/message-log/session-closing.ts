import type { TeamSession } from "../types.ts";
import { isEmptyBody } from "./empty-body.ts";

/**
 * What the investor reads about how a closed team session ended: the
 * minutes, or else the portfolio manager's closing summary, or else that the
 * portfolio manager could not work. Null while the session runs or is
 * interrupted, and when the session left none of these.
 */
export type SessionClosing =
  | { kind: "minutes"; text: string }
  | { kind: "summary"; text: string }
  | { kind: "couldNotWork" }
  | null;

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
    pmCouldNotWork,
  }: {
    /** The session's entries in message log order, or at least its notes. */
    entries: readonly { agent: string; kind: string; body: string }[];
    pm: string | undefined;
    pmCouldNotWork: boolean;
  },
): SessionClosing {
  if (session.status !== "closed") return null;
  if (session.minutes !== null) {
    return { kind: "minutes", text: session.minutes };
  }
  if (pmCouldNotWork) return { kind: "couldNotWork" };
  const last = entries.findLast(
    (entry) => entry.kind === "note" && entry.agent === pm,
  );
  return last === undefined || isEmptyBody(last.body)
    ? null
    : { kind: "summary", text: last.body };
}
