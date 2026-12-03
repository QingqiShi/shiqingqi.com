import { logAiRun } from "#src/ai/log-ai-run.ts";
import type { StoredAttachments } from "#src/assistant/check-attachments.ts";
import { describeError } from "#src/assistant/describe-error.ts";
import type { TripsDb } from "#src/db/types.ts";
import {
  READER_MODEL_ID,
  type Reader,
  type ReaderFile,
} from "./reader/reader-agent.ts";
import type { TurnEvents } from "./turn-events.ts";
import { stoppedByPerson } from "./turn-stop.ts";

/**
 * Gives the files to the reader, once, and keeps what it found: the names,
 * kinds and sizes of the files and the items, never the files themselves.
 * A failure keeps no items, and the turn goes on without them.
 */
export async function readFiles({
  db,
  userId,
  tripId,
  files,
  reader,
  events,
  signal,
}: {
  db: TripsDb;
  userId: string;
  tripId: string | null;
  files: readonly ReaderFile[];
  reader: Reader;
  events: TurnEvents;
  signal: AbortSignal;
}): Promise<StoredAttachments> {
  const started = performance.now();
  const outcome = await reader(files, signal);
  const status =
    outcome.status === "ok"
      ? "read"
      : stoppedByPerson(signal)
        ? "stopped"
        : "failed";
  try {
    await logAiRun(db, userId, {
      tripId,
      kind: "reader",
      model: READER_MODEL_ID,
      status:
        outcome.status === "ok"
          ? "ok"
          : status === "stopped"
            ? "aborted"
            : outcome.timedOut
              ? "timeout"
              : "failed",
      use: outcome.use,
      durationMs: performance.now() - started,
    });
  } catch (error) {
    console.error("The AI run log failed:", describeError(error));
  }
  const stored: StoredAttachments = {
    status,
    files: files.map(({ name, kind, data }) => ({
      name,
      kind,
      size: data.byteLength,
    })),
    items: outcome.status === "ok" ? outcome.items : [],
  };
  events.push({
    type: "attachments",
    status: stored.status,
    items: stored.items.length,
  });
  return stored;
}
