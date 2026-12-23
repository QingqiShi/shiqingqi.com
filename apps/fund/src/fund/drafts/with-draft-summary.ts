import type { SessionClosing } from "../message-log/session-closing.ts";
import type { TeamSession } from "../types.ts";

/** The session as it looks once it has ended with the summary `draft`; as it is when the draft is null or another session's. */
export function withDraftSummary<
  S extends Pick<TeamSession, "id" | "status"> & { closing: SessionClosing },
>(session: S, draft: { teamSessionId: string; text: string } | null): S {
  return draft?.teamSessionId === session.id
    ? {
        ...session,
        status: "closed",
        closing: { kind: "text", text: draft.text },
      }
    : session;
}
