import {
  storableActivity,
  type AgentActivity,
  type AgentRunProgress,
} from "./agent-activity.ts";
import type { ToolCallObserver } from "./agent-tool.ts";

const MAX_RECENT = 6;
const WRITE_INTERVAL_MS = 1000;
/** How long `settle` waits for a write that has started. */
const SETTLE_MS = 2000;

function logFailedWrite(error: unknown) {
  // Drizzle puts the query's values in its message, and these hold mail
  // subjects. The cause has only the database's error.
  const cause = error instanceof Error && error.cause ? error.cause : error;
  console.error(
    "Agent progress write failed",
    cause instanceof Error ? cause.message : "unknown error",
  );
}

/**
 * Records what the tool calls of a run are doing. It keeps only the newest
 * state and runs one write at a time, at most one per second. So parallel
 * calls cannot write out of order, and no call waits for the database. When a
 * write fails, the error is logged and the next change writes again.
 */
export function trackRunProgress(
  write: (progress: AgentRunProgress) => Promise<void>,
) {
  const inFlight = new Map<symbol, AgentActivity>();
  let recent: AgentActivity[] = [];
  let changed = false;
  let settled = false;
  let writing: Promise<void> | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let lastWriteAt = Number.NEGATIVE_INFINITY;

  function schedule() {
    if (settled || !changed || writing || timer) return;
    timer = setTimeout(
      () => {
        timer = null;
        changed = false;
        lastWriteAt = Date.now();
        writing = write({ inFlight: [...inFlight.values()], recent })
          .catch(logFailedWrite)
          .finally(() => {
            writing = null;
            schedule();
          });
      },
      Math.max(0, lastWriteAt + WRITE_INTERVAL_MS - Date.now()),
    );
  }

  const observe: ToolCallObserver = (described) => {
    const activity = storableActivity(described);
    const call = Symbol();
    inFlight.set(call, activity);
    changed = true;
    schedule();
    return () => {
      inFlight.delete(call);
      recent = [activity, ...recent].slice(0, MAX_RECENT);
      changed = true;
      schedule();
    };
  };

  return {
    observe,
    /** Stops further writes, and waits up to 2 seconds for the one that has started. */
    settle: async () => {
      settled = true;
      if (timer) clearTimeout(timer);
      if (!writing) return;
      let timeout: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([
        writing,
        new Promise((resolve) => {
          timeout = setTimeout(resolve, SETTLE_MS);
        }),
      ]);
      clearTimeout(timeout);
    },
  };
}
