/** The line that a retry sends to resume the agent session that the failure interrupted. */
export const RETRY_LINE =
  "A technical problem interrupted your last turn. Everything you had already done still stands, so pick up where you left off.";

/** The pauses before the second and the third attempt of a turn. */
export const RETRY_PAUSES_MS: readonly number[] = [15_000, 60_000];

const MAX_REASON = 300;

/** `text` cut to at most 300 characters, or "no reason was given" when it is empty. */
export function failureReason(text: string): string {
  const reason = text.trim().slice(0, MAX_REASON);
  return reason === "" ? "no reason was given" : reason;
}

/**
 * One attempt of a turn failed in the agent session: the SDK threw, the
 * result was not a success, or the agent session ended without a result.
 * `sessionId` is set when the attempt had started an agent session. That
 * agent session then holds the turn's message.
 */
export class AgentSessionFailure extends Error {
  override name = "AgentSessionFailure";
  readonly reason: string;
  readonly sessionId: string | undefined;

  constructor(reason: string, sessionId: string | undefined) {
    super(reason);
    this.reason = failureReason(reason);
    this.sessionId = sessionId;
  }
}

/** Every attempt of an agent's turn failed: the agent cannot work now. */
export class AgentUnavailableError extends Error {
  override name = "AgentUnavailableError";
  readonly agentId: string;
  readonly reason: string;
  readonly attempts: number;

  constructor(agentId: string, reason: string, attempts: number) {
    super(
      `${agentId}'s agent session failed ${String(attempts)} times in a row: ${reason}`,
    );
    this.agentId = agentId;
    this.reason = reason;
    this.attempts = attempts;
  }
}

export interface RetryOptions {
  pauses: readonly number[];
  /** Waits `ms`, or less when the runner process stops. */
  wait: (ms: number) => Promise<void>;
  /** The error that stopped the runner process, or undefined while it runs. No attempt starts once it is set. */
  stopped: () => Error | undefined;
  /** Runs after a failed attempt, before the pause; see `AgentSessionCall.afterFailedAttempt`. */
  afterFailedAttempt?: () => Promise<void>;
}

/**
 * Runs a turn with `attempt`. After an `AgentSessionFailure` it runs the
 * turn again, once for each pause. When an earlier attempt has started an
 * agent session, the next attempt resumes it with `RETRY_LINE`, so that
 * nothing the agent did is done twice. Otherwise it sends `prompt` again.
 * Throws `AgentUnavailableError` when the last attempt fails too, and throws
 * any other error at once.
 */
export async function withRetries(
  agentId: string,
  prompt: string,
  attempt: (prompt: string) => Promise<string>,
  { pauses, wait, stopped, afterFailedAttempt }: RetryOptions,
): Promise<string> {
  let reached = false;
  let last: AgentSessionFailure | undefined;
  for (let index = 0; index <= pauses.length; index++) {
    if (index > 0) {
      const stop = stopped();
      if (stop !== undefined) throw stop;
      await afterFailedAttempt?.();
      await wait(pauses[index - 1] ?? 0);
    }
    const stop = stopped();
    if (stop !== undefined) throw stop;
    try {
      return await attempt(reached ? RETRY_LINE : prompt);
    } catch (error) {
      if (!(error instanceof AgentSessionFailure)) throw error;
      last = error;
      reached ||= error.sessionId !== undefined;
    }
  }
  throw new AgentUnavailableError(
    agentId,
    last?.reason ?? "no reason was given",
    pauses.length + 1,
  );
}
