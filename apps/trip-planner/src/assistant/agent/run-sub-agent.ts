import "server-only";
import type { ModelUse } from "#src/ai/empty-use.ts";
import { logAiRun, type AiRun } from "#src/ai/log-ai-run.ts";
import { describeError } from "#src/assistant/describe-error.ts";
import { ToolDenied } from "./agent-tool.ts";
import type { TurnContext } from "./turn-context.ts";
import { stoppedByUser, TURN_STOPPED } from "./turn-stop.ts";

/**
 * Runs a sub-agent of the turn with a time limit, and records the run. It
 * throws the denial of a stopped turn when the user stopped the turn.
 */
export async function runSubAgent<
  Outcome extends {
    status: "ok" | "unavailable";
    use: ModelUse;
    timedOut?: boolean;
    web?: AiRun["web"];
  },
>(
  context: TurnContext,
  run: { kind: "research" | "reader"; model: string; ms: number },
  agent: (signal: AbortSignal) => Promise<Outcome>,
): Promise<Outcome> {
  const started = performance.now();
  const signal = AbortSignal.any([context.signal, AbortSignal.timeout(run.ms)]);
  const outcome = await agent(signal);
  try {
    await logAiRun(context.db, context.userId, {
      tripId: context.tripId,
      kind: run.kind,
      model: run.model,
      status:
        outcome.status === "ok"
          ? "ok"
          : stoppedByUser(signal)
            ? "aborted"
            : outcome.timedOut
              ? "timeout"
              : "failed",
      use: outcome.use,
      web: outcome.web,
      durationMs: performance.now() - started,
    });
  } catch (error) {
    console.error("The AI run log failed:", describeError(error));
  }
  if (stoppedByUser(signal)) throw new ToolDenied(TURN_STOPPED);
  return outcome;
}
