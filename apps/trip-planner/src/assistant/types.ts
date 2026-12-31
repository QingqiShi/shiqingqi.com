import type { CardAction } from "./agent/research/research-cards.ts";
import type { ResearchCard } from "./agent/research/research-list.ts";
import type { CreatedTrip } from "./agent/trip-view.ts";
import type { TurnEvent, TurnStatus } from "./agent/turn-events.ts";
import type { AttachmentKind } from "./check-attachments.ts";
import type { ChangeStatus } from "./store/changes.ts";

export type { CardAction, ChangeStatus, CreatedTrip, ResearchCard, TurnEvent };

/** What a button on a card saved, as a change that the user can undo. */
export interface CardActionView {
  changeId: string;
  status: ChangeStatus;
  dayId: string;
  canUndo: boolean;
}

/** A research card, with the newest result of each of its buttons. */
export type CardView = ResearchCard & {
  actions: Partial<Record<CardAction, CardActionView>>;
};

/** A day of the trip, for the day picker of a card. */
export interface DayChoice {
  id: string;
  /** The number that the trip page shows. */
  number: number;
  date: string;
}

/** A file of a user's message. */
export interface AttachmentChip {
  name: string;
  kind: AttachmentKind;
}

/**
 * Why a proposal could not be saved when the user accepted it.
 * `trip_changed`: something that the proposal changes was changed after the
 * proposal was made. `no_longer_fits`: its changes cannot be applied to the
 * trip as it is now.
 */
export type DenialReason = "trip_changed" | "no_longer_fits";

/**
 * One thing to draw in a conversation, in order. `key` is stable for a
 * stored conversation. Texts are plain text from the user or the model: render
 * them as text, never as HTML.
 */
export type TranscriptItem =
  /** What the user wrote, without the app's lines, and the files that they attached. */
  | {
      type: "member";
      key: string;
      text: string;
      attachments?: AttachmentChip[];
    }
  | { type: "assistant"; key: string; text: string }
  /** A compact line for one tool call, such as `read_trip` or `memory`, or for a change that the server denied. */
  | {
      type: "tool";
      key: string;
      tool: string;
      /** Only in a turn that streams now: the call has not ended. */
      running?: boolean;
    }
  /**
   * A change that the assistant saved (`applied`) or proposed (`proposal`),
   * with its status now. `canUndo`: show Undo. A pending proposal shows
   * Accept and Skip.
   */
  | {
      type: "change";
      key: string;
      changeId: string;
      kind: "applied" | "proposal";
      status: ChangeStatus;
      summary: string;
      dayIds: string[];
      canUndo: boolean;
      /** Why it is `denied`, when it is. */
      denial?: DenialReason;
      /** The attached file that the change came from, as the server checked it. */
      fromFile?: string;
    }
  /** A question with options to tap; a tap sends the option as the user's next message. */
  | { type: "question"; key: string; question: string; options: string[] }
  /** The assistant wrote to, deleted from or renamed a memory file. `path` is in its scope, such as `preferences.md`. */
  | {
      type: "remembered";
      key: string;
      scope: "trip" | "personal";
      path: string;
      action: "written" | "deleted" | "renamed";
      /** The start of the text that was written, on one line. */
      text?: string;
    }
  /** The one quiet line of a turn in which the assistant read a skill. */
  | { type: "worked"; key: string }
  /** Cards of research items, with what the user did with each. */
  | { type: "cards"; key: string; changeId: string; cards: CardView[] }
  /** The trip that the assistant made in this conversation, as it was then. */
  | ({ type: "trip"; key: string } & CreatedTrip)
  /** The user decided on a change, after the turn that made it. */
  | {
      type: "event";
      key: string;
      changeId: string;
      decision: "accepted" | "skipped" | "undone" | "denied";
      summary: string;
    }
  /** The user stopped the answer above. */
  | { type: "stopped"; key: string };

export interface ConversationInfo {
  id: string;
  startedAt: string;
  /** Null for a conversation with no message yet. */
  lastMessageAt: string | null;
  /** Null while it is the open conversation. */
  endedAt: string | null;
  /** A few sentences, or null until the conversation ends (or when the summary failed). */
  summary: string | null;
}

export interface AssistantState {
  /** The open conversation, or null when the user has none in this trip yet. */
  conversation: ConversationInfo | null;
  transcript: TranscriptItem[];
  /** The user's turn that is running in this trip: poll again, and do not send. */
  runningTurnId: string | null;
  /** The trip's current version, as `digest(trip)` gives it in the browser; null when there is no trip yet. */
  version: string | null;
  /** The web addresses of the conversation's research lists: only these show as links in the assistant's text. */
  links: string[];
  /** The days of the trip, to add a card to. */
  days: DayChoice[];
}

export interface ConversationTranscript {
  conversation: ConversationInfo;
  transcript: TranscriptItem[];
  runningTurnId: string | null;
  links: string[];
}

/** One line of the stream of a sent message. The first is `started`; the last is `done`. */
export type StreamLine =
  { type: "started"; conversationId: string; turnId: string } | TurnEvent;

/** Why the last message did not get a full answer: how its turn ended, or why it did not start. */
export type SendFailure =
  | Exclude<TurnStatus, "ok" | "stopped">
  | "too_long"
  | "busy"
  | "attachments"
  /** A file cannot be opened, such as a PDF with a password. */
  | "attachment_unreadable"
  | "request_failed";

export type MemoryScopeName = "trip" | "personal";

export interface MemoryFile {
  /** In its scope, such as `preferences.md`. */
  path: string;
  content: string;
  updatedAt: string;
}

export interface DeletedMemoryFile {
  id: string;
  path: string;
  content: string;
}

export interface MemoryLists {
  /** The trip's memory, which every member reads. */
  trip: MemoryFile[];
  /** The user's own memory, across all trips. */
  personal: MemoryFile[];
  /** What was deleted from each, newest first, for a member who can bring it back. */
  deleted: Record<MemoryScopeName, DeletedMemoryFile[]>;
}

export type DecideOutcome =
  | { status: "done"; version?: string }
  /** The change is not in a status that allows this, such as a second accept. */
  | { status: "not_allowed" }
  /** The trip changed where this change touches it: a proposal is now denied; an undo can be tried again. */
  | { status: "conflict" }
  /** A turn runs: try again when it ends. */
  | { status: "busy" };
