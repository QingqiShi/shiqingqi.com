import { and, eq, sql } from "drizzle-orm";
import { agentRuns } from "#src/assistant/db/schema.ts";
import type { AssistantDb } from "#src/assistant/db/types.ts";
import { logFailedWrite, settleWithin } from "./log-failed-write.ts";
import type { AgentStepRecord } from "./types.ts";

/**
 * Keeps the steps of a run and adds each one to `agent_runs.transcript` as it
 * ends, so that a run cut off by its function keeps the steps it finished and
 * a page can show them while it runs. One write at a time, in order; each
 * sends the steps the row lacks and applies only while the row holds exactly
 * the steps written before, so the stored steps are always the first steps of
 * the run, with none twice. A failed write is logged and the next step's
 * write sends its steps again. A write after the run's final update changes
 * nothing, because that update takes the run out of `running`, and it
 * stores every step itself when the row lacks one (`allStored`).
 */
export function recordRunSteps({
  db,
  userId,
  runId,
}: {
  db: AssistantDb;
  userId: string;
  runId: string;
}) {
  const steps: AgentStepRecord[] = [];
  let written = 0;
  let settled = false;
  let writing: Promise<void> = Promise.resolve();

  async function write() {
    if (settled || written === steps.length) return;
    const unwritten = steps.slice(written);
    try {
      const updated = await db
        .update(agentRuns)
        .set({
          transcript: sql`${agentRuns.transcript} || ${JSON.stringify(unwritten)}::jsonb`,
        })
        .where(
          and(
            eq(agentRuns.id, runId),
            eq(agentRuns.userId, userId),
            eq(agentRuns.status, "running"),
            sql`jsonb_array_length(${agentRuns.transcript}) = ${written}`,
          ),
        )
        .returning({ id: agentRuns.id });
      if (updated.length > 0) written += unwritten.length;
    } catch (error) {
      logFailedWrite("Agent step write failed", error);
    }
  }

  return {
    steps,
    add: (step: AgentStepRecord) => {
      steps.push(step);
      writing = writing.then(write);
    },
    /** Whether the row holds every step. */
    allStored: () => written === steps.length,
    /** Stops the writes, and waits a short time for the one that has started. */
    settle: async () => {
      settled = true;
      await settleWithin(writing);
    },
  };
}
