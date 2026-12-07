import { and, eq, sql } from "drizzle-orm";
import type { AgentRunProgress } from "#src/assistant/agent/agent-activity.ts";
import { statusOf, type RunStatus } from "#src/assistant/agent/status-of.ts";
import type {
  AgentStepRecord,
  AgentUsage,
} from "#src/assistant/agent/types.ts";
import {
  agentActions,
  agentRuns,
  type AgentTask,
} from "#src/assistant/db/schema.ts";
import type { UserScope } from "#src/assistant/db/types.ts";

/** One agent run with all it kept, for its page. */
export interface RunDetail {
  id: string;
  task: AgentTask;
  status: RunStatus;
  modelId: string;
  startedAt: Date;
  endedAt: Date | null;
  /** Null for runs before it was kept. */
  prompt: string | null;
  finalText: string | null;
  steps: AgentStepRecord[];
  usage: AgentUsage | null;
  errorMessage: string | null;
  /** What it does now; null unless it runs. */
  progress: AgentRunProgress | null;
  /** How many changes it made. */
  actions: number;
}

/** What a run's page polls for while the run goes on: the steps after those it has. */
export interface RunUpdate {
  status: RunStatus;
  progress: AgentRunProgress | null;
  steps: AgentStepRecord[];
}

function ownRun(userId: string, runId: string) {
  return and(eq(agentRuns.id, runId), eq(agentRuns.userId, userId));
}

/** One run of the user, or null when the user has no run with this id. */
export async function readRun(
  { db, userId }: UserScope,
  runId: string,
  now: Date,
): Promise<RunDetail | null> {
  const [runs, actions] = await Promise.all([
    db
      .select({
        id: agentRuns.id,
        task: agentRuns.task,
        status: agentRuns.status,
        modelId: agentRuns.modelId,
        startedAt: agentRuns.startedAt,
        endedAt: agentRuns.endedAt,
        prompt: agentRuns.prompt,
        finalText: agentRuns.finalText,
        steps: agentRuns.transcript,
        usage: agentRuns.usage,
        errorMessage: agentRuns.errorMessage,
        progress: agentRuns.progress,
      })
      .from(agentRuns)
      .where(ownRun(userId, runId)),
    db.$count(
      agentActions,
      and(eq(agentActions.userId, userId), eq(agentActions.runId, runId)),
    ),
  ]);
  const run = runs.at(0);
  if (!run) return null;
  const status = statusOf(run, now);
  return {
    ...run,
    status,
    progress: status === "running" ? run.progress : null,
    actions,
  };
}

/**
 * The steps of one run of the user from index `from` on, with its status,
 * so that a page that has the steps before `from` gets only the new ones.
 * Null when the user has no run with this id.
 */
export async function readRunUpdate(
  { db, userId }: UserScope,
  runId: string,
  from: number,
  now: Date,
): Promise<RunUpdate | null> {
  const run = (
    await db
      .select({
        status: agentRuns.status,
        startedAt: agentRuns.startedAt,
        progress: agentRuns.progress,
        steps: sql<
          AgentStepRecord[]
        >`jsonb_path_query_array(${agentRuns.transcript}, '$[$from to last]', jsonb_build_object('from', ${from}::integer))`,
      })
      .from(agentRuns)
      .where(ownRun(userId, runId))
  ).at(0);
  if (!run) return null;
  const status = statusOf(run, now);
  return {
    status,
    progress: status === "running" ? run.progress : null,
    steps: run.steps,
  };
}
