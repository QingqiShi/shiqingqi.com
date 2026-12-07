import type { AgentRunStatus } from "#src/assistant/db/schema.ts";

/** A run still `running` after this has outlived its function (at most 800 s): it was cut off. */
export const INTERRUPTED_AFTER_MS = 15 * 60_000;

export type RunStatus = AgentRunStatus | "interrupted";

/** The run's status as the pages show it: a run that still says `running` long after its function ended was cut off. */
export function statusOf(
  run: { status: AgentRunStatus; startedAt: Date },
  now: Date,
): RunStatus {
  if (
    run.status === "running" &&
    now.getTime() - run.startedAt.getTime() > INTERRUPTED_AFTER_MS
  ) {
    return "interrupted";
  }
  return run.status;
}
