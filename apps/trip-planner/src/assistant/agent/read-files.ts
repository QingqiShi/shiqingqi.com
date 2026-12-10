import { logAiRun } from "#src/ai/log-ai-run.ts";
import type { StoredAttachments } from "#src/assistant/check-attachments.ts";
import { describeError } from "#src/assistant/describe-error.ts";
import type { TripsDb } from "#src/db/types.ts";
import {
  ATTACHMENT_READER_MODEL_ID,
  type AttachmentReader,
  type AttachmentReaderFile,
} from "./attachment-reader/attachment-reader-agent.ts";
import type { TurnEvents } from "./turn-events.ts";
import { stoppedByUser } from "./turn-stop.ts";

/**
 * Sends the files to the attachment reader once, and stores the result: the
 * names, kinds and sizes of the files and the items found in them, never the
 * files themselves. When the reader fails, no items are stored and the turn
 * goes on without them.
 */
export async function readFiles({
  db,
  userId,
  tripId,
  files,
  attachmentReader,
  events,
  signal,
}: {
  db: TripsDb;
  userId: string;
  tripId: string | null;
  files: readonly AttachmentReaderFile[];
  attachmentReader: AttachmentReader;
  events: TurnEvents;
  signal: AbortSignal;
}): Promise<StoredAttachments> {
  const started = performance.now();
  const outcome = await attachmentReader(files, signal);
  const status =
    outcome.status === "ok"
      ? "read"
      : stoppedByUser(signal)
        ? "stopped"
        : "failed";
  try {
    await logAiRun(db, userId, {
      tripId,
      kind: "reader",
      model: ATTACHMENT_READER_MODEL_ID,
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
