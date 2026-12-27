import type { HarnessValues } from "@tuja/agent-harness/types";
import type { AttachmentFileInfo } from "#src/assistant/check-attachments.ts";
import type { TripsDb } from "#src/db/types.ts";
import { ToolDenied } from "./agent-tool.ts";
import type { FileReader } from "./files/file-agent.ts";
import type { Researcher } from "./research/research-agent.ts";
import type { TurnEvent } from "./turn-events.ts";

/** What the tools of one turn act on, and as whom. */
export interface TurnContext {
  db: TripsDb;
  /** The user: every read and write runs as this user. */
  userId: string;
  /** Null in a conversation that starts a new trip, until `create_trip` makes it. */
  tripId: string | null;
  conversationId: string;
  turnId: string;
  emit: (event: TurnEvent) => void;
  /** What the user wrote in this turn: the only source of links for the research sub-agent. */
  memberText: string;
  researcher: Researcher;
  /** The files of this conversation, by name. */
  files: ReadonlyMap<string, AttachmentFileInfo>;
  /** The bytes of stored files as base64, by id, for the messages of this turn that name them. A tool adds what it stores. */
  fileData: Map<string, string>;
  fileReader: FileReader;
  /** The words and the settings of the assistant. They stay the same for the whole turn. */
  values: HarnessValues;
  /** Aborts when the turn runs out of time, or the user stops it. */
  signal: AbortSignal;
}

const NO_TRIP =
  "There is no trip yet: this conversation starts a new one. Make it with create_trip first.";

/** The id of the turn's trip. Throws a denial, which the model reads, when there is no trip yet. */
function tripOf(context: TurnContext): string {
  if (context.tripId === null) throw new ToolDenied(NO_TRIP);
  return context.tripId;
}

export const turnContext = { tripOf };
