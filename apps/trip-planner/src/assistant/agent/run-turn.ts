import type { AnthropicLanguageModelOptions } from "@ai-sdk/anthropic";
import { editedSkills, NO_EDITS } from "@tuja/agent-harness/edited-text";
import { readHarnessEdits } from "@tuja/agent-harness/read-harness-edits";
import type { HarnessEdits } from "@tuja/agent-harness/types";
import type { SupportedLocale } from "@tuja/i18n/types";
import { getAnthropicProvider } from "@tuja/server-clients/get-anthropic-provider";
import {
  hasToolCall,
  streamText,
  type LanguageModel,
  type ModelMessage,
  type SystemModelMessage,
} from "ai";
import "server-only";
import { addStepUse } from "#src/ai/add-step-use.ts";
import { emptyUse, type ModelUse } from "#src/ai/empty-use.ts";
import { logAiRun } from "#src/ai/log-ai-run.ts";
import {
  checkAttachments,
  LONG_PASTE_CHARS,
  PASTED_TEXT_NAMES,
  uniqueNames,
  type AttachmentDenied,
  type AttachmentFileInfo,
} from "#src/assistant/check-attachments.ts";
import { describeError } from "#src/assistant/describe-error.ts";
import {
  getTripSkills,
  type TripSkill,
} from "#src/assistant/skills/get-trip-skills.ts";
import { conversations } from "#src/assistant/store/conversations.ts";
import {
  files as storedFiles,
  type FileBytes,
} from "#src/assistant/store/files.ts";
import { messages, type NewMessage } from "#src/assistant/store/messages.ts";
import type { TripsDb } from "#src/db/types.ts";
import { asViewer } from "#src/trips/as-viewer.ts";
import { assistantPrompt } from "./assistant-prompt.ts";
import { contextManagement } from "./context-management.ts";
import {
  conversationMessages,
  type ConversationEvent,
} from "./conversation-messages.ts";
import { attachedFiles, type AttachedFile } from "./files/attached-files.ts";
import { fileAgent, type FileReader } from "./files/file-agent.ts";
import { fileParts } from "./files/file-parts.ts";
import { HARNESS_IDS } from "./harness-ids.ts";
import { researchAgent, type Researcher } from "./research/research-agent.ts";
import { memberLinks } from "./research/research-brief.ts";
import { tripAgentModels } from "./trip-agent-models.ts";
import { tripView } from "./trip-view.ts";
import type { TurnContext } from "./turn-context.ts";
import { TurnEvents, type TurnEvent, type TurnStatus } from "./turn-events.ts";
import { TurnStop } from "./turn-stop.ts";
import { turnTools } from "./turn-tools.ts";

/** The longest message, in characters, that a turn accepts. */
export const MAX_MESSAGE_CHARS = 20_000;

/** How long a turn holds the lock, in seconds. The model's deadline is earlier, so the lock expires on its own only after a crash. */
const TURN_LOCK_SECONDS = 330;
const TURN_DEADLINE_MS = 280_000;
/** When less than this time is left before the deadline, the next step is the last, so that a long turn still ends with an answer. */
const WRAP_UP_MS = 60_000;
const EARLIER_SUMMARIES = 3;
/** How many recent conversations to search for those summaries: a short conversation may have none. */
const RECENT_CONVERSATIONS = 20;

function instructions(edits: HarnessEdits): SystemModelMessage {
  return {
    role: "system",
    content: assistantPrompt.instructions(edits),
    // Tools come before the system prompt in the request, so this one
    // breakpoint caches both. It lasts an hour because people often take
    // minutes to answer.
    providerOptions: {
      anthropic: { cacheControl: { type: "ephemeral", ttl: "1h" } },
    },
  };
}

/** Puts a cache breakpoint on the last message of a step's history, so that the next step reads the earlier messages from the cache. */
function withCacheBreakpoint(history: ModelMessage[]): ModelMessage[] {
  const last = history.at(-1);
  if (!last) return history;
  return [
    ...history.slice(0, -1),
    {
      ...last,
      providerOptions: {
        ...last.providerOptions,
        anthropic: { cacheControl: { type: "ephemeral" } },
      },
    },
  ];
}

const WRAP_UP: ModelMessage = {
  role: "system",
  content:
    "The app ends this turn now, and no more tools run in it. Answer the user with what you have: say what is done and what is not.",
};

const REFUSED_TURN: ConversationEvent = {
  type: "refused_turn",
  text: "The user sent a message that got no answer, because a safety check stopped it. It is not shown here, and neither are the steps that followed it. Changes that those steps saved are in the trip.",
};

export interface TurnRequest {
  db: TripsDb;
  /** The user, a member who can change the trip. */
  userId: string;
  /** How the model names the user, such as a name or an email address. */
  askerName: string;
  conversationId: string;
  text: string;
  /** For a test or a script. Default: the time of the call. */
  now?: Date;
  /** For a test or a script. Default: the model of `tripAgentModels`. */
  model?: LanguageModel;
  /** For a test or a script. Default: 280 s, under the lock's time. */
  deadlineMs?: number;
  /** For a test or a script. Default: the web research sub-agent. */
  researcher?: Researcher;
  /**
   * The files of the message, each with the kind that the server found from
   * its bytes. They are stored with the conversation. The model gets a small
   * one in the message and reads a large one a part at a time.
   */
  attachments?: readonly AttachedFile[];
  /** For a test or a script. Default: the reading sub-agent. */
  fileReader?: FileReader;
  /** For a test or a script. Default: the trip skills of the app. */
  skills?: () => Promise<readonly TripSkill[]>;
  /** For a test or a script. Default: the user's edits from the Agents app. */
  edits?: HarnessEdits;
  /** The language of the user's screen, for a message with no words that the user typed. */
  locale?: SupportedLocale;
}

export type TurnStart =
  | {
      status: "started";
      turnId: string;
      /** What happens in the turn, from its start, for each watcher. */
      events: AsyncIterable<TurnEvent>;
      /**
       * Settles when the turn is stored and its lock is free; it never
       * rejects. Keep the server alive until then, such as with `after`.
       */
      finished: Promise<TurnStatus>;
    }
  /** No open conversation of the user with this id, in a trip that the user can change. */
  | { status: "not_found" }
  /** Another turn of the user in this trip is running. */
  | { status: "busy" }
  /** The text is longer than `MAX_MESSAGE_CHARS`, or the message has neither text nor a file. */
  | { status: "too_long" }
  /** The message has more files, or larger files, than the limits allow, or a file that cannot be opened. */
  | { status: AttachmentDenied }
  /** The message could not be stored. The lock is free again, and the log has the error without its message. */
  | { status: "failed" };

/**
 * Runs one turn of the assistant: the user's message, then the model's
 * answer with its tool calls. It gives a handle once the turn has started;
 * the turn then runs on the server until it ends, even when nobody watches
 * it, and stores each step when the step ends. A failed turn keeps what it stored,
 * and frees the lock.
 */
export async function runTurn(request: TurnRequest): Promise<TurnStart> {
  const { db, userId, conversationId } = request;
  let text = request.text.trim();
  if (text.length > MAX_MESSAGE_CHARS) return { status: "too_long" };
  const sent = [...(request.attachments ?? [])];
  if (text.length > LONG_PASTE_CHARS) {
    sent.push({
      name: PASTED_TEXT_NAMES[request.locale ?? "en"],
      kind: "text",
      mediaType: "text/plain",
      data: new TextEncoder().encode(text),
    });
    text = "";
  }
  if (text.length === 0 && sent.length === 0) return { status: "too_long" };
  const denial = checkAttachments(
    sent.map((file) => ({ kind: file.kind, size: file.data.byteLength })),
  );
  if (denial) return { status: denial };
  const opened = await Promise.all(sent.map((file) => fileParts.open(file)));
  if (opened.includes(null)) return { status: "attachment_unreadable" };
  const now = request.now ?? new Date();
  const edits =
    request.edits ?? (await readHarnessEdits(HARNESS_IDS.assistant));

  const taken = await asViewer(db, userId, async (tx) => {
    const conversation = await conversations.get(tx, conversationId);
    if (!conversation || conversation.endedAt) return null;
    const turnId = await conversations.takeTurn(
      tx,
      conversationId,
      TURN_LOCK_SECONDS,
    );
    return turnId ? { turnId, tripId: conversation.tripId } : "busy";
  });
  if (taken === null) return { status: "not_found" };
  if (taken === "busy") return { status: "busy" };
  const { turnId, tripId } = taken;

  const events = new TurnEvents();
  const stop = new TurnStop({ db, userId, conversationId, turnId });
  const deadlineMs = Math.max(
    1,
    Math.round(
      Math.min(request.deadlineMs ?? TURN_DEADLINE_MS, TURN_DEADLINE_MS),
    ),
  );
  const deadline = AbortSignal.timeout(deadlineMs);
  const wrapUpAt = performance.now() + deadlineMs - WRAP_UP_MS;
  const files = new Map<string, AttachmentFileInfo>();
  const fileData = new Map<string, string>();
  const context: TurnContext = {
    db,
    userId,
    tripId,
    conversationId,
    turnId,
    emit: (event) => {
      events.push(event);
    },
    memberText: text,
    researcher: request.researcher ?? researchAgent(edits),
    files,
    fileData,
    fileReader: request.fileReader ?? fileAgent(edits),
    edits,
    signal: AbortSignal.any([deadline, stop.signal]),
  };

  let history: ModelMessage[];
  try {
    history = await asViewer(db, userId, async (tx) => {
      const trip = tripId === null ? null : await tripView.read(tx, tripId);
      if (tripId !== null && !trip) {
        throw new Error("The trip of the conversation is gone.");
      }
      const conversation = await conversationMessages.read(tx, conversationId);
      for (const entry of conversation) {
        if (entry.kind !== "model") continue;
        for (const file of entry.attachments?.files ?? []) {
          files.set(file.name, file);
        }
      }
      const names = uniqueNames(
        sent.map((file) => file.name),
        files.keys(),
      );
      const add = async (file: FileBytes) => {
        const id = await storedFiles.add(tx, conversationId, turnId, file);
        if (id === null) throw new Error("The turn lost its lock.");
        return id;
      };
      const stored: AttachmentFileInfo[] = [];
      const parts = [];
      for (const [index, file] of sent.entries()) {
        const found = opened[index];
        if (!found) continue;
        const id = await add(file);
        const shownId = found.shown ? await add(found.shown) : undefined;
        const info: AttachmentFileInfo = {
          name: names[index],
          kind: file.kind,
          id,
          ...(shownId !== undefined && { shownId }),
          inMessage: found.inMessage,
          ...found.facts,
        };
        stored.push(info);
        files.set(info.name, info);
        if (!found.inMessage) {
          parts.push({ notHeld: info.name });
          continue;
        }
        const shown = found.shown ?? file;
        fileData.set(shownId ?? id, attachedFiles.base64(shown));
        parts.push(
          attachedFiles.part(shownId ?? id, {
            name: info.name,
            mediaType: shown.mediaType,
          }),
        );
      }
      const tapped = conversationMessages.isOptionTap(conversation, text);
      const ownWords = memberLinks(text).reduce(
        (rest, link) => rest.replaceAll(link, ""),
        text,
      );
      const appLanguage =
        tapped || !/\p{L}/u.test(ownWords) ? (request.locale ?? null) : null;
      const isFirst = !conversationMessages
        .withoutRefusedTurns(conversation)
        .some((entry) => entry.kind === "model");
      const earlier =
        isFirst && tripId !== null
          ? (await conversations.list(tx, tripId, RECENT_CONVERSATIONS))
              .flatMap(({ id, startedAt, summary }) =>
                id !== conversationId && summary !== null
                  ? [{ startedAt, summary }]
                  : [],
              )
              .slice(0, EARLIER_SUMMARIES)
          : [];
      const userMessage = conversationMessages.userMessage(
        text,
        parts,
        earlier.length > 0 ? [assistantPrompt.earlierBlock(earlier)] : [],
      );
      const appMessage: ModelMessage = {
        role: "system",
        content: assistantPrompt.appMessage({
          askerName: request.askerName,
          trip,
          version: trip && tripView.version(trip),
          now,
          hasLink: memberLinks(text).length > 0,
          files: stored,
          hasEarlier: earlier.length > 0,
          appLanguage,
        }),
      };
      const seq = await messages.append(tx, conversationId, turnId, [
        conversationMessages.modelEntry(
          userMessage,
          stored.length > 0 ? { files: stored } : undefined,
        ),
        conversationMessages.modelEntry(appMessage),
      ]);
      if (seq === null) throw new Error("The turn lost its lock.");
      const said = conversationMessages.forModel([
        ...conversation,
        {
          kind: "model",
          seq,
          message: userMessage,
          attachments: stored.length > 0 ? { files: stored } : null,
        },
        {
          kind: "model",
          seq: seq + 1,
          message: appMessage,
          attachments: null,
        },
      ]);
      return said;
    });
    history = await attachedFiles.filled(context, history);
  } catch (error) {
    console.error("The assistant turn could not start:", describeError(error));
    stop.endWatch();
    await release(db, userId, conversationId, turnId);
    return { status: "failed" };
  }
  const finished = drive({
    request,
    context,
    turnId,
    events,
    history,
    wrapUpAt,
    deadline,
    stop,
  });
  return { status: "started", turnId, events, finished };
}

async function release(
  db: TripsDb,
  userId: string,
  conversationId: string,
  turnId: string,
) {
  try {
    await asViewer(db, userId, (tx) =>
      conversations.releaseTurn(tx, conversationId, turnId),
    );
  } catch (error) {
    console.error("The assistant turn kept its lock:", describeError(error));
  }
}

async function drive({
  request,
  context,
  turnId,
  events,
  history,
  wrapUpAt,
  deadline,
  stop,
}: {
  request: TurnRequest;
  context: TurnContext;
  turnId: string;
  events: TurnEvents;
  history: ModelMessage[];
  wrapUpAt: number;
  deadline: AbortSignal;
  stop: TurnStop;
}): Promise<TurnStatus> {
  const { db, userId, conversationId } = request;
  const { edits = NO_EDITS } = context;
  const models = tripAgentModels(edits);
  const started = performance.now();
  const use: ModelUse = emptyUse();
  let stored = 0;
  let saving = Promise.resolve();

  const append = (entries: NewMessage[]) => {
    saving = saving.then(async () => {
      const added = await asViewer(db, userId, (tx) =>
        messages.append(tx, conversationId, turnId, entries),
      );
      if (added === null) throw new Error("The turn lost its lock.");
    });
    return saving;
  };

  /** Adds the response messages after the stored ones, in order. */
  const store = (responseMessages: readonly ModelMessage[]) => {
    const fresh = responseMessages.slice(stored);
    stored = responseMessages.length;
    return fresh.length === 0
      ? saving
      : append(
          fresh.map((message) => conversationMessages.modelEntry(message)),
        );
  };

  const signal = AbortSignal.any([deadline, stop.modelSignal]);
  let status: TurnStatus;
  try {
    const skills = await (request.skills ?? getTripSkills)();
    const tools = turnTools(context, editedSkills(skills, edits));
    const result = streamText({
      model: request.model ?? getAnthropicProvider().chat(models.assistant),
      instructions: instructions(edits),
      messages: history,
      allowSystemInMessages: true,
      tools,
      abortSignal: signal,
      stopWhen: [
        hasToolCall("ask_user"),
        stop.afterTools,
        // A step that the output limit cut can still end with a complete tool call, which would make the loop go on.
        ({ steps }) => steps.at(-1)?.finishReason === "length",
      ],
      onError: ({ error }) => {
        console.error("The model's stream failed:", describeError(error));
      },
      providerOptions: {
        anthropic: {
          contextManagement: contextManagement(Object.keys(tools)),
          effort: models.effort,
          thinking: {
            type: "adaptive",
            blockBinding: { prefixMismatchBehavior: "drop_block" },
          },
        } satisfies AnthropicLanguageModelOptions,
      },
      // Store each step's messages before the next step starts, so that a
      // stopped turn keeps the steps that it finished.
      prepareStep: async ({
        stepNumber,
        initialMessages,
        responseMessages,
      }) => {
        await store(responseMessages);
        stop.modelStarts(stepNumber);
        const isLast = stepNumber > 0 && performance.now() > wrapUpAt;
        const prompt = [
          ...initialMessages,
          ...(await attachedFiles.filled(context, responseMessages)),
        ];
        return {
          messages: withCacheBreakpoint(isLast ? [...prompt, WRAP_UP] : prompt),
          ...(isLast && { toolChoice: "none" as const }),
        };
      },
      onToolExecutionStart: () => {
        stop.modelEnds();
      },
      onStepEnd: (step) => {
        addStepUse(use, step);
      },
    });
    let streamError: unknown = null;
    const compactionIds = new Set<string>();
    for await (const part of result.stream) {
      if (part.type === "text-start") {
        const metadata = part.providerMetadata;
        if (
          metadata !== undefined &&
          "anthropic" in metadata &&
          metadata.anthropic.type === "compaction"
        ) {
          compactionIds.add(part.id);
        }
      } else if (part.type === "text-end") {
        compactionIds.delete(part.id);
      } else if (part.type === "text-delta") {
        if (!compactionIds.has(part.id)) {
          events.push({ type: "text", text: part.text });
          stop.addText(part.id, part.text);
        }
      } else if (part.type === "finish-step") {
        stop.stepEnds();
      } else if (part.type === "finish") {
        stop.modelEnds();
      } else if (part.type === "error") {
        streamError = part.error;
      }
    }
    if (streamError !== null) {
      throw streamError instanceof Error
        ? streamError
        : new Error("The model's stream failed.", { cause: streamError });
    }
    if (signal.aborted) throw new Error("The turn ended early.");
    const steps = await result.steps;
    const lastStep = steps[steps.length - 1];
    const isRefused = lastStep.finishReason === "content-filter";
    await (isRefused
      ? append([conversationMessages.eventEntry(REFUSED_TURN)])
      : store(await result.responseMessages));
    const isUnfinished =
      lastStep.finishReason === "length" ||
      (lastStep.finishReason === "tool-calls" &&
        !lastStep.toolCalls.some(({ toolName }) => toolName === "ask_user"));
    status = isUnfinished
      ? "cut_off"
      : isRefused || lastStep.finishReason === "error"
        ? "failed"
        : "ok";
  } catch (error) {
    status = deadline.aborted ? "timeout" : "failed";
    if (!stop.endedTurn) {
      console.error("The assistant turn failed:", describeError(error));
    }
  }
  stop.endWatch();
  if (stop.endedTurn) {
    status = "stopped";
    void append(stop.entries());
  }
  try {
    await saving;
  } catch (error) {
    status = "failed";
    console.error(
      "The assistant turn was not stored whole:",
      describeError(error),
    );
  }
  await release(db, userId, conversationId, turnId);
  try {
    await logAiRun(db, userId, {
      tripId: context.tripId,
      kind: "assistant",
      model: models.assistant,
      status: status === "cut_off" || status === "stopped" ? "aborted" : status,
      use,
      durationMs: performance.now() - started,
    });
  } catch (error) {
    console.error("The AI run log failed:", describeError(error));
  }
  events.push({ type: "done", status });
  return status;
}
