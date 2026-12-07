import {
  generateText,
  isStepCount,
  type LanguageModelUsage,
  type ModelMessage,
  type StepResult,
  type ToolSet,
} from "ai";
import { and, eq } from "drizzle-orm";
import type { AssistantModel } from "#src/assistant/ai/types.ts";
import {
  agentActions,
  agentRuns,
  type AgentRunStatus,
  type AgentTask,
} from "#src/assistant/db/schema.ts";
import { storableText } from "#src/assistant/db/storable-text.ts";
import type { AssistantDb } from "#src/assistant/db/types.ts";
import { storableActivity, type AgentActivity } from "./agent-activity.ts";
import {
  TOOL_SEARCH,
  toAiTools,
  type AgentTools,
  type ToolCallObserver,
} from "./agent-tool.ts";
import { recordRunSteps } from "./record-run-steps.ts";
import { trackRunProgress } from "./track-run-progress.ts";
import type { AgentStepRecord, AgentUsage, ModelTokens } from "./types.ts";

/** How long a model call that started before `endsAt` may go on after it. */
const OVERRUN_MS = 45_000;
const MAX_OUTPUT_TOKENS = 8000;
/** Long enough for a report and for what the reader says of a few mails, so that the run's page shows them whole. */
const MAX_TEXT_CHARS = 20_000;
const MAX_VALUE_CHARS = 20_000;
const MAX_ERROR_CHARS = 300;

export type NewAgentAction = Omit<
  typeof agentActions.$inferInsert,
  "id" | "runId" | "userId" | "createdAt" | "undoneAt"
>;

/** What the tools of a run can do with the run. */
export interface AgentRunContext {
  logAction: (action: NewAgentAction) => Promise<void>;
  /** For the tokens of a sub-agent call. */
  addUsage: (modelId: string, usage: LanguageModelUsage) => void;
}

/** One kind of job for the agent. */
interface AgentTaskSpec {
  task: AgentTask;
  instructions: string;
  prompt: string;
  maxSteps: number;
  /** How much effort the model spends on the task. */
  reasoning: "medium" | "high";
  tools: (context: AgentRunContext) => AgentTools;
  /**
   * The tool that delivers the task's result. The run ends once `done`
   * says the tool succeeded. At the step cap or after `endsAt`, the last
   * step has only this tool and is told to call it, so that a long run
   * still delivers.
   */
  finish?: { tool: string; done: () => boolean };
}

export interface AgentRunResult {
  runId: string;
  status: AgentRunStatus;
  steps: number;
  text: string | null;
  /** The step cap or the time made the last step call the finish tool. */
  forcedFinish: boolean;
}

function cut(text: string, limit: number) {
  return storableText(
    text.length > limit ? `${text.slice(0, limit - 1)}…` : text,
  );
}

function json(value: unknown) {
  try {
    return cut(JSON.stringify(value), MAX_VALUE_CHARS);
  } catch {
    return "(not JSON)";
  }
}

function recordStep(
  step: StepResult<ToolSet>,
  activities: ReadonlyMap<string, AgentActivity>,
): AgentStepRecord {
  const calls: AgentStepRecord["calls"] = [];
  const results: AgentStepRecord["results"] = [];
  for (const part of step.content) {
    if (part.type === "tool-call") {
      const activity = activities.get(part.toolCallId);
      calls.push({
        id: part.toolCallId,
        tool: part.toolName,
        input: json(part.input),
        ...(activity ? { activity } : {}),
      });
    } else if (part.type === "tool-result") {
      results.push({
        id: part.toolCallId,
        tool: part.toolName,
        output: json(part.output),
      });
    } else if (part.type === "tool-error") {
      results.push({
        id: part.toolCallId,
        tool: part.toolName,
        output: json({ error: String(part.error) }),
      });
    }
  }
  return {
    text: step.text ? cut(step.text, MAX_TEXT_CHARS) : null,
    reasoning: step.reasoningText
      ? cut(step.reasoningText, MAX_TEXT_CHARS)
      : null,
    calls,
    results,
    finishReason: step.finishReason,
  };
}

function addTokens(
  usage: AgentUsage,
  modelId: string,
  add: LanguageModelUsage,
) {
  const tokens: ModelTokens = usage[modelId] ?? {
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
  };
  usage[modelId] = {
    inputTokens: tokens.inputTokens + (add.inputTokens ?? 0),
    outputTokens: tokens.outputTokens + (add.outputTokens ?? 0),
    cacheReadTokens:
      tokens.cacheReadTokens + (add.inputTokenDetails.cacheReadTokens ?? 0),
    cacheWriteTokens:
      tokens.cacheWriteTokens + (add.inputTokenDetails.cacheWriteTokens ?? 0),
  };
}

/**
 * The messages of the next step, with an Anthropic cache breakpoint on the
 * last one only, so that each step reads the steps before it from the cache.
 */
function withCacheBreakpoint(messages: ModelMessage[]): ModelMessage[] {
  const last = messages.at(-1);
  if (!last) return messages;
  return [
    ...messages.slice(0, -1),
    {
      ...last,
      providerOptions: {
        ...last.providerOptions,
        anthropic: { cacheControl: { type: "ephemeral" } },
      },
    },
  ];
}

/**
 * The task's instructions, with the names of the tools that load only
 * through the tool search: the model does not know of them otherwise.
 */
function instructionsFor(spec: AgentTaskSpec, tools: AgentTools) {
  const deferred = Object.entries(tools)
    .filter(([, tool]) => !tool.loadUpFront)
    .map(([name]) => name);
  if (deferred.length === 0) return spec.instructions;
  return `${spec.instructions}

${TOOL_SEARCH} loads these tools when you need them: ${deferred.join(", ")}.`;
}

function isAbort(error: unknown) {
  return (
    error instanceof Error &&
    (error.name === "AbortError" || error.name === "TimeoutError")
  );
}

/**
 * Runs one agent for one user: the model calls the task's tools until it
 * stops, reaches `maxSteps`, or the time reaches `endsAt`. The run, its
 * prompt, each step as it ends and its tokens go to `agent_runs`; the tools write what they
 * change to `agent_actions`. A failed model call ends the run as `failed`
 * and does not throw: what the tools did before it stays done and logged.
 */
export async function runAgent(
  {
    db,
    userId,
    model,
    endsAt,
    now,
  }: {
    db: AssistantDb;
    userId: string;
    model: AssistantModel;
    endsAt: number;
    now: () => Date;
  },
  spec: AgentTaskSpec,
): Promise<AgentRunResult> {
  const [run] = await db
    .insert(agentRuns)
    .values({
      userId,
      task: spec.task,
      modelId: model.id,
      startedAt: now(),
      prompt: storableText(spec.prompt),
    })
    .returning({ id: agentRuns.id });
  const usage: AgentUsage = {};
  const steps = recordRunSteps({ db, userId, runId: run.id });
  const activities = new Map<string, AgentActivity>();
  const context: AgentRunContext = {
    logAction: async (action) => {
      await db
        .insert(agentActions)
        .values({ ...action, runId: run.id, userId });
    },
    addUsage: (modelId, added) => {
      addTokens(usage, modelId, added);
    },
  };

  const progress = trackRunProgress(async (snapshot) => {
    await db
      .update(agentRuns)
      .set({ progress: snapshot })
      .where(
        and(
          eq(agentRuns.id, run.id),
          eq(agentRuns.userId, userId),
          // A write that is late for the final update changes no row.
          eq(agentRuns.status, "running"),
        ),
      );
  });

  const observe: ToolCallObserver = (activity, callId) => {
    activities.set(callId, storableActivity(activity));
    return progress.observe(activity, callId);
  };

  let status: AgentRunStatus;
  let text: string | null = null;
  let errorMessage: string | null = null;
  let forcedFinish = false;
  const { finish } = spec;
  const finished = () => finish?.done() ?? false;
  const outOfTime = () => now().getTime() >= endsAt;
  try {
    const left = endsAt - now().getTime();
    const tools = spec.tools(context);
    const result = await generateText({
      model: model.model,
      instructions: instructionsFor(spec, tools),
      messages: [{ role: "user", content: spec.prompt }],
      tools: toAiTools(tools, observe),
      stopWhen: [
        isStepCount(spec.maxSteps),
        finished,
        () => outOfTime() && (!finish || forcedFinish),
      ],
      reasoning: spec.reasoning,
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      abortSignal: Number.isFinite(left)
        ? AbortSignal.timeout(Math.max(0, left) + OVERRUN_MS)
        : undefined,
      prepareStep: ({ stepNumber, initialMessages, responseMessages }) => {
        const history = [...initialMessages, ...responseMessages];
        if (!finish || (stepNumber < spec.maxSteps - 1 && !outOfTime())) {
          return { messages: withCacheBreakpoint(history) };
        }
        forcedFinish = true;
        // The API refuses a forced tool choice and a step with no thinking,
        // so this step keeps only the finish tool and asks for it.
        return {
          messages: withCacheBreakpoint([
            ...history,
            {
              role: "user",
              content: `The time for this task is up. Call ${finish.tool} now with what you have.`,
            },
          ]),
          activeTools: [finish.tool],
          toolChoice: "auto",
        };
      },
      onStepEnd: (step) => {
        steps.add(recordStep(step, activities));
        addTokens(usage, model.id, step.usage);
      },
    });
    text = result.text.trim() ? cut(result.text.trim(), MAX_TEXT_CHARS) : null;
    status =
      result.finishReason === "tool-calls" && !finished() ? "stopped" : "done";
  } catch (error) {
    status = isAbort(error) ? "stopped" : "failed";
    errorMessage = cut(
      error instanceof Error ? error.message : String(error),
      MAX_ERROR_CHARS,
    );
    console.error("Agent run ended early", spec.task, errorMessage);
  }
  await Promise.all([progress.settle(), steps.settle()]);
  await db
    .update(agentRuns)
    .set({
      status,
      endedAt: now(),
      finalText: text,
      ...(steps.allStored() ? {} : { transcript: [...steps.steps] }),
      usage,
      errorMessage,
      progress: null,
    })
    .where(and(eq(agentRuns.id, run.id), eq(agentRuns.userId, userId)));
  return {
    runId: run.id,
    status,
    steps: steps.steps.length,
    text,
    forcedFinish,
  };
}
