import { ApiError } from "@tuja/auth-ui/api-error";
import { fetchJson } from "@tuja/auth-ui/fetch-json";
import type { SupportedLocale } from "@tuja/i18n/types";
import type {
  AssistantState,
  CardAction,
  DecideOutcome,
  MemoryLists,
  MemoryScopeName,
  ConversationInfo,
  ConversationTranscript,
  StreamLine,
} from "./types.ts";

export type {
  AssistantState,
  AttachmentChip,
  CardAction,
  CardView,
  ChangeStatus,
  CreatedTrip,
  DayChoice,
  DecideOutcome,
  DeletedMemoryFile,
  MemoryFile,
  MemoryLists,
  MemoryScopeName,
  DenialReason,
  ConversationInfo,
  ConversationTranscript,
  SendFailure,
  StreamLine,
  TranscriptItem,
  TurnEvent,
} from "./types.ts";

/** The longest message that the assistant takes. */
export const MAX_MESSAGE_CHARS = 20_000;
/** The longest memory file. */
export const MAX_MEMORY_FILE_CHARS = 4000;

async function post<T>(path: string, body: unknown, signal?: AbortSignal) {
  const response = await fetchJson(path, {
    method: "POST",
    body: JSON.stringify(body),
    signal,
  });
  return (await response.json()) as T;
}

async function* lines(response: Response): AsyncGenerator<StreamLine> {
  if (!response.body) return;
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffered = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffered += value;
    let end = buffered.indexOf("\n");
    while (end !== -1) {
      const line = buffered.slice(0, end).trim();
      buffered = buffered.slice(end + 1);
      if (line !== "") yield JSON.parse(line) as StreamLine;
      end = buffered.indexOf("\n");
    }
  }
}

/**
 * Calls the trip assistant from the browser as the signed-in member. Each
 * call throws `ApiError` when the server denies it: 401 with no session, 404
 * for a trip, conversation, change or memory that the user may not use, 409
 * `busy` while a turn of the user is running in the trip, and 400
 * `invalid_body`.
 */
export const assistantApi = {
  /**
   * Sends the user's message and yields the events of the turn: `started`
   * first, with the conversation that the message went to (a new one after 4
   * hours with no message), and `done` last. The turn runs on the server
   * whatever happens here. When the stream breaks or the page closes, the
   * turn has not failed: poll `state` until `runningTurnId` is null. Aborting
   * only stops the reading, and makes the generator throw. The server answers
   * 400 `invalid_body` for an empty text or one over `MAX_MESSAGE_CHARS`.
   */
  async *send(
    input: {
      /** Null on New trip: the message goes to the user's conversation that starts a trip. */
      tripId: string | null;
      text: string;
      /** Up to 4 images, PDFs or pasted texts (`text/plain`), within the limits of `check-attachments.ts`. */
      files?: readonly { name: string; blob: Blob }[];
      /** The language of the screen: the server uses it to name a long pasted text that it turns into an attachment. */
      locale?: SupportedLocale;
    },
    signal?: AbortSignal,
  ): AsyncGenerator<StreamLine> {
    const files = input.files ?? [];
    if (files.length === 0) {
      const response = await fetchJson("/api/assistant/send", {
        method: "POST",
        body: JSON.stringify({
          tripId: input.tripId,
          text: input.text,
          locale: input.locale,
        }),
        signal,
      });
      yield* lines(response);
      return;
    }
    const form = new FormData();
    if (input.tripId !== null) form.set("tripId", input.tripId);
    form.set("text", input.text);
    if (input.locale) form.set("locale", input.locale);
    for (const file of files) form.append("file", file.blob, file.name);
    const response = await fetch("/api/assistant/send", {
      method: "POST",
      body: form,
      signal,
      credentials: "same-origin",
    });
    if (!response.ok) {
      const data: unknown = await response.json().catch(() => null);
      const code =
        typeof data === "object" &&
        data !== null &&
        "error" in data &&
        typeof data.error === "string"
          ? data.error
          : "request_failed";
      throw new ApiError(code, response.status, data, null);
    }
    yield* lines(response);
  },

  /**
   * Reads the user's open conversation with its transcript, whether a turn is
   * running, and the trip's version. It creates nothing. Poll it while
   * `runningTurnId` is set and no stream is being read. With a null trip, it
   * reads the user's conversation that starts a trip, if that conversation
   * was active in the last 4 hours.
   */
  state(tripId: string | null, signal?: AbortSignal): Promise<AssistantState> {
    return post("/api/assistant/state", { tripId }, signal);
  },

  /**
   * Reads the trip's version, for any member. When it differs from
   * `digest(trip)` of the trip on screen, read the trip again.
   */
  version(tripId: string, signal?: AbortSignal): Promise<{ version: string }> {
    return post("/api/assistant/version", { tripId }, signal);
  },

  /** Ends the open conversation and writes its summary, then opens a new one. An open conversation with no messages is kept as it is. */
  startNew(tripId: string): Promise<AssistantState> {
    return post("/api/assistant/new", { tripId });
  },

  /** Lists the user's conversations in the trip that have messages, including the open one, newest first, each with its summary. */
  conversations(
    tripId: string,
  ): Promise<{ conversations: ConversationInfo[] }> {
    return post("/api/assistant/conversations", { tripId });
  },

  /** One conversation of the user, with its transcript. */
  conversation(
    conversationId: string,
    signal?: AbortSignal,
  ): Promise<ConversationTranscript> {
    return post(
      "/api/assistant/conversations/read",
      { conversationId },
      signal,
    );
  },

  /**
   * Stops a turn that is running in the user's conversation; a turn that has
   * already ended is left as it is. The running turn ends shortly after, with
   * status `stopped`, and keeps what it saved before.
   */
  stop(conversationId: string, turnId: string): Promise<{ ok: true }> {
    return post("/api/assistant/stop", { conversationId, turnId });
  },

  /** Reopens an earlier conversation, so that it becomes the open one. The conversation that was open ends, and its summary is written. */
  reopen(conversationId: string): Promise<AssistantState> {
    return post("/api/assistant/conversations/reopen", { conversationId });
  },

  /**
   * Accepts or skips a proposal, or undoes a change. The server applies only
   * the ops that it stored. After `done` with a `version`, read the trip
   * again; then read `state` for the card's new status.
   */
  decide(
    changeId: string,
    decision: "accept" | "skip" | "undo",
  ): Promise<DecideOutcome> {
    return post("/api/assistant/decide", { changeId, decision });
  },

  /**
   * Taps a button on a research card: "add" puts the place in the day,
   * "backup" saves it there as a backup. The server builds the change from
   * the card that it stored, saves it as a change that can be undone, and
   * performs each action of a card only once. After `done`, read the trip
   * again, then `state`.
   */
  cardAction(input: {
    changeId: string;
    itemId: string;
    action: CardAction;
    dayId: string;
  }): Promise<DecideOutcome> {
    return post("/api/assistant/card", input);
  },

  /** The trip's memory and the user's own, for the memory panel. */
  memory(tripId: string): Promise<MemoryLists> {
    return post("/api/assistant/memory", { tripId });
  },

  /**
   * Writes a memory file, replacing any file at its path. The server answers
   * 422 `invalid` for a path that is not like `preferences.md`, and 422
   * `full` when the scope already holds 100 files.
   */
  writeMemory(input: {
    tripId: string;
    scope: MemoryScopeName;
    path: string;
    content: string;
  }): Promise<{ ok: true }> {
    return post("/api/assistant/memory/write", input);
  },

  deleteMemory(input: {
    tripId: string;
    scope: MemoryScopeName;
    path: string;
  }): Promise<{ ok: true }> {
    return post("/api/assistant/memory/delete", input);
  },

  /** Brings a deleted memory file back. The server answers 422 `exists` when another file has its path now, and 422 `full` like `writeMemory`. */
  restoreMemory(input: {
    tripId: string;
    scope: MemoryScopeName;
    id: string;
  }): Promise<{ ok: true }> {
    return post("/api/assistant/memory/restore", input);
  },
};
