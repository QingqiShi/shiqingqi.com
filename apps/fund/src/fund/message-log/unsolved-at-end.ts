import type { FundDb } from "#src/db/types.ts";
import { appendToMessageLog, SERVER_SPEAKER } from "./append-to-message-log.ts";

/** An agent that was still unavailable when the runner process ended, after its agent session kept failing, as the runner reports. */
export interface UnsolvedAgent {
  agentId: string;
  reason: string;
}

/** Adds an `unsolved` entry to the message log for each agent that could not work, addressed to that agent, with the runner's reason. */
export async function recordUnsolved(
  tx: FundDb,
  teamSessionId: string,
  unsolved: readonly UnsolvedAgent[],
): Promise<void> {
  for (const agent of unsolved) {
    await appendToMessageLog(tx, teamSessionId, {
      agent: SERVER_SPEAKER,
      kind: "unsolved",
      toAgents: [agent.agentId],
      body: agent.reason,
    });
  }
}

/**
 * The agents that could not work in the session's last runner process: the
 * `unsolved` entries after the last `resumed` entry. Earlier entries are left
 * out because an agent that was unavailable in an earlier runner process may
 * have worked afterwards. `entries` are in message log order.
 */
export function unsolvedAtEnd(
  entries: readonly {
    kind: string;
    toAgents: readonly string[];
    body: string;
  }[],
): UnsolvedAgent[] {
  const lastResume = entries.findLastIndex((entry) => entry.kind === "resumed");
  return entries
    .slice(lastResume + 1)
    .filter((entry) => entry.kind === "unsolved")
    .flatMap((entry) =>
      entry.toAgents.map((agentId) => ({ agentId, reason: entry.body })),
    );
}

/**
 * `unsolved` without the portfolio manager when the note that interrupted the
 * session already gives the portfolio manager's reason, so that the user
 * reads that failure once. Another agent that failed for the same reason
 * stays in the list, because the note speaks only of the portfolio manager.
 */
export function unsolvedBesidesInterruptedNote(
  unsolved: readonly UnsolvedAgent[],
  pmId: string | undefined,
  interruptedNote: string | null,
): UnsolvedAgent[] {
  return unsolved.filter(
    ({ agentId, reason }) =>
      agentId !== pmId ||
      interruptedNote === null ||
      !interruptedNote.includes(reason),
  );
}
