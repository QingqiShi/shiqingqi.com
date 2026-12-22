import { and, asc, desc, eq, inArray } from "drizzle-orm";
import "server-only";
import type { FundDb } from "#src/db/types.ts";
import { agents, messageLogEntries } from "../fund-schema.ts";
import {
  sessionClosing,
  type SessionClosing,
} from "../message-log/session-closing.ts";
import {
  unsolvedAtEnd,
  unsolvedBesidesInterruptedNote,
  type UnsolvedAgent,
} from "../message-log/unsolved-at-end.ts";
import type { TeamSession } from "../types.ts";

/** How a team session ended, or why it stopped. */
export interface SessionEnd {
  /** Why the team session stopped. Set only while it is interrupted. */
  interruptNote: string | null;
  /** The agents that could not work in the team session's last runner process (`unsolved`), except the portfolio manager when `interruptNote` already gives the reason. */
  unsolvedBesidesNote: UnsolvedAgent[];
  closing: SessionClosing;
}

/** How each of `sessions` ended. */
export async function loadSessionEnds(
  db: FundDb,
  sessions: readonly Pick<TeamSession, "id" | "status" | "minutes">[],
): Promise<(id: string) => SessionEnd> {
  const summed = sessions.filter(
    ({ status, minutes }) => status === "closed" && minutes === null,
  );
  const [managers, entries, lastNotes] = await Promise.all([
    db.select({ id: agents.id }).from(agents).where(eq(agents.role, "pm")),
    sessions.length === 0
      ? []
      : db
          .select({
            teamSessionId: messageLogEntries.teamSessionId,
            kind: messageLogEntries.kind,
            toAgents: messageLogEntries.toAgents,
            body: messageLogEntries.body,
          })
          .from(messageLogEntries)
          .where(
            and(
              inArray(
                messageLogEntries.teamSessionId,
                sessions.map(({ id }) => id),
              ),
              inArray(messageLogEntries.kind, [
                "unsolved",
                "resumed",
                "interrupted",
              ]),
            ),
          )
          .orderBy(asc(messageLogEntries.position)),
    summed.length === 0
      ? []
      : db
          .selectDistinctOn([messageLogEntries.teamSessionId], {
            teamSessionId: messageLogEntries.teamSessionId,
            body: messageLogEntries.body,
          })
          .from(messageLogEntries)
          .innerJoin(
            agents,
            and(eq(agents.id, messageLogEntries.agent), eq(agents.role, "pm")),
          )
          .where(
            and(
              inArray(
                messageLogEntries.teamSessionId,
                summed.map(({ id }) => id),
              ),
              eq(messageLogEntries.kind, "note"),
            ),
          )
          .orderBy(
            asc(messageLogEntries.teamSessionId),
            desc(messageLogEntries.position),
          ),
  ]);
  const pm = managers.at(0)?.id;
  const ends = new Map(
    sessions.map((session): [string, SessionEnd] => {
      const own = entries.filter(
        ({ teamSessionId }) => teamSessionId === session.id,
      );
      const interruptNote =
        session.status === "interrupted"
          ? (own.findLast(({ kind }) => kind === "interrupted")?.body ?? null)
          : null;
      return [
        session.id,
        {
          interruptNote,
          unsolvedBesidesNote: unsolvedBesidesInterruptedNote(
            unsolvedAtEnd(own),
            pm,
            interruptNote,
          ),
          closing: sessionClosing(session, {
            entries: own,
            pm,
            lastNote:
              lastNotes.find(
                ({ teamSessionId }) => teamSessionId === session.id,
              )?.body ?? null,
          }),
        },
      ];
    }),
  );
  return (id) => {
    const end = ends.get(id);
    if (end === undefined) throw new Error(`Session ${id} was not asked for`);
    return end;
  };
}
