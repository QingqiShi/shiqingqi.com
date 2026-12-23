import type { AnthropicLanguageModelOptions } from "@ai-sdk/anthropic";
import type { SupportedLocale } from "@tuja/i18n/types";
import { claudeModelId } from "@tuja/server-clients/claude-model-id";
import { getAnthropicProvider } from "@tuja/server-clients/get-anthropic-provider";
import {
  hasToolCall,
  streamText,
  tool,
  type LanguageModel,
  type ModelMessage,
  type SystemModelMessage,
  type ToolSet,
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
} from "#src/assistant/check-attachments.ts";
import { describeError } from "#src/assistant/describe-error.ts";
import {
  getTripSkills,
  type TripSkill,
} from "#src/assistant/skills/get-trip-skills.ts";
import { conversations } from "#src/assistant/store/conversations.ts";
import { messages, type NewMessage } from "#src/assistant/store/messages.ts";
import type { TripsDb } from "#src/db/types.ts";
import { asViewer } from "#src/trips/as-viewer.ts";
import { callAgentTool, ToolDenied, type AgentTool } from "./agent-tool.ts";
import {
  assistantPrompt,
  ATTACHMENT,
  MEMBER_LINK,
} from "./assistant-prompt.ts";
import {
  attachmentReaderAgent,
  type AttachmentReader,
  type AttachmentReaderFile,
} from "./attachment-reader/attachment-reader-agent.ts";
import { contextManagement } from "./context-management.ts";
import {
  conversationMessages,
  type ConversationEvent,
} from "./conversation-messages.ts";
import { LOAD_SKILL, loadSkill } from "./load-skill.ts";
import { memoryTool } from "./memory-tool.ts";
import { readFiles } from "./read-files.ts";
import { researchAgent, type Researcher } from "./research/research-agent.ts";
import { memberLinks } from "./research/research-brief.ts";
import { researchTools } from "./research/research-tools.ts";
import { tripTools } from "./trip-tools.ts";
import { tripView } from "./trip-view.ts";
import { TurnEvents, type TurnEvent, type TurnStatus } from "./turn-events.ts";
import { hasStopped, TURN_STOPPED, TurnStop } from "./turn-stop.ts";
import { TurnTrust, type TurnContext } from "./turn-trust.ts";

export const ASSISTANT_MODEL_ID = claudeModelId("claude-sonnet-5-6");

/** The longest message, in characters, that a turn accepts. */
export const MAX_MESSAGE_CHARS = 20_000;
/** How long the attachment reader may take, so that the turn keeps time to answer. */
const ATTACHMENT_READER_MS = 60_000;

/** How long a turn holds the lock, in seconds. The model's deadline is earlier, so the lock expires on its own only after a crash. */
const TURN_LOCK_SECONDS = 330;
const TURN_DEADLINE_MS = 280_000;
/** When less than this time is left before the deadline, the next step is the last, so that a long turn still ends with an answer. */
const WRAP_UP_MS = 60_000;
const EARLIER_SUMMARIES = 3;
/** How many recent conversations to search for those summaries: a short conversation may have none. */
const RECENT_CONVERSATIONS = 20;

const INSTRUCTIONS: SystemModelMessage = {
  role: "system",
  content: assistantPrompt.instructions,
  // Tools come before the system prompt in the request, so this one
  // breakpoint caches both. It lasts an hour because people often take
  // minutes to answer.
  providerOptions: {
    anthropic: { cacheControl: { type: "ephemeral", ttl: "1h" } },
  },
};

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

/** The same tools in the same order for every turn, so that the cached prefix stays the same. */
function aiTools(context: TurnContext, skills: readonly TripSkill[]): ToolSet {
  const unlessStopped = (agentTool: AgentTool): AgentTool => ({
    ...agentTool,
    execute: async (input, call) => {
      const stopped = await asViewer(context.db, context.userId, (tx) =>
        hasStopped(tx, context),
      );
      if (stopped) throw new ToolDenied(TURN_STOPPED);
      return agentTool.execute(input, call);
    },
  });
  const wrap = (name: string, agentTool: AgentTool) =>
    tool({
      description: agentTool.description,
      inputSchema: agentTool.inputSchema,
      execute: async (input: unknown, { toolCallId }) => {
        context.emit({ type: "tool", toolCallId, tool: name, state: "start" });
        try {
          return await callAgentTool(unlessStopped(agentTool), input, {
            toolCallId,
          });
        } finally {
          context.emit({ type: "tool", toolCallId, tool: name, state: "end" });
        }
      },
    });
  return {
    ...Object.fromEntries(
      Object.entries({
        ...tripTools(context),
        ...researchTools(context),
        ...(skills.length > 0 && { [LOAD_SKILL]: loadSkill(context, skills) }),
      }).map(([name, each]) => [name, wrap(name, each)]),
    ),
    memory: memoryTool(context),
  };
}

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
  /** For a test or a script. Default: `ASSISTANT_MODEL_ID`. */
  model?: LanguageModel;
  /** For a test or a script. Default: 280 s, under the lock's time. */
  deadlineMs?: number;
  /** For a test or a script. Default: the web research sub-agent on `claude-haiku-5-5`. */
  researcher?: Researcher;
  /**
   * The files of the message, each with the kind that the server found from
   * its bytes. Only the attachment reader sees the files. A turn with files
   * can only propose changes, and it writes no memory.
   */
  attachments?: readonly AttachmentReaderFile[];
  /** For a test or a script. Default: the attachment reader sub-agent on `claude-haiku-5-5`. */
  attachmentReader?: AttachmentReader;
  /** For a test or a script. Default: the trip skills of the app. */
  skills?: () => Promise<readonly TripSkill[]>;
  /** The user's language. It sets the name of a long text that becomes an attachment. */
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
  /** The message has more files, or larger files, than the limits allow. */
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
  const decoder = new TextDecoder();
  const denial = checkAttachments(
    sent.map((file) => ({
      kind: file.kind,
      size: file.data.byteLength,
      chars: file.kind === "text" ? decoder.decode(file.data).length : 0,
    })),
  );
  if (denial) return { status: denial };
  const names = uniqueNames(sent.map((file) => file.name));
  const files = sent.map((file, index) => ({ ...file, name: names[index] }));
  const now = request.now ?? new Date();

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

  const trust = new TurnTrust();
  if (files.length > 0) trust.taint(ATTACHMENT);
  // The model can call research and change_trip in one step, and then the
  // change runs before the page text comes in. A link can bring page text,
  // so it taints the turn at the start.
  if (memberLinks(text).length > 0) trust.taint(MEMBER_LINK);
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
  const attachmentNames = new Set(names);
  const context: TurnContext = {
    db,
    userId,
    tripId,
    conversationId,
    turnId,
    trust,
    emit: (event) => {
      events.push(event);
    },
    memberText: text,
    researcher: request.researcher ?? researchAgent(),
    attachmentNames,
    signal: AbortSignal.any([deadline, stop.signal]),
  };

  let history: ModelMessage[];
  try {
    const stored =
      files.length > 0
        ? await readFiles({
            db,
            userId,
            tripId,
            files,
            attachmentReader:
              request.attachmentReader ?? attachmentReaderAgent(),
            events,
            signal: AbortSignal.any([
              context.signal,
              AbortSignal.timeout(ATTACHMENT_READER_MS),
            ]),
          })
        : undefined;
    history = await asViewer(db, userId, async (tx) => {
      const trip = tripId === null ? null : await tripView.read(tx, tripId);
      if (tripId !== null && !trip) {
        throw new Error("The trip of the conversation is gone.");
      }
      const conversation = await conversationMessages.read(tx, conversationId);
      for (const entry of conversation) {
        if (entry.kind !== "model") continue;
        for (const file of entry.attachments?.files ?? []) {
          attachmentNames.add(file.name);
        }
      }
      const tapped = conversationMessages.isOptionTap(conversation, text);
      if (
        tapped &&
        (await conversationMessages.holdsUntrusted(
          tx,
          conversationId,
          conversation,
        ))
      ) {
        trust.holdMemory();
      }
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
      const userMessage = conversationMessages.userMessage(text, [
        ...(stored ? [assistantPrompt.attachmentBlock(stored)] : []),
        ...(earlier.length > 0 ? [assistantPrompt.earlierBlock(earlier)] : []),
      ]);
      const appMessage: ModelMessage = {
        role: "system",
        content: assistantPrompt.appMessage({
          askerName: request.askerName,
          trip,
          version: trip && tripView.version(trip),
          now,
          untrusted: trust.reason,
          hasAttachments: stored !== undefined,
          hasEarlier: earlier.length > 0,
          appLanguage,
        }),
      };
      const seq = await messages.append(tx, conversationId, turnId, [
        conversationMessages.modelEntry(userMessage, stored),
        conversationMessages.modelEntry(appMessage),
      ]);
      if (seq === null) throw new Error("The turn lost its lock.");
      return conversationMessages.forModel([
        ...conversation,
        {
          kind: "model",
          seq,
          message: userMessage,
          attachments: stored ?? null,
        },
        { kind: "model", seq: seq + 1, message: appMessage, attachments: null },
      ]);
    });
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
    const tools = aiTools(context, await (request.skills ?? getTripSkills)());
    const result = streamText({
      model: request.model ?? getAnthropicProvider().chat(ASSISTANT_MODEL_ID),
      instructions: INSTRUCTIONS,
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
          effort: "medium",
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
        const prompt = [...initialMessages, ...responseMessages];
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
      model: ASSISTANT_MODEL_ID,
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
