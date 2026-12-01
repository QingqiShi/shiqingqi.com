import { homedir } from "node:os";
import { REPO_DIR } from "./team-folders.ts";

/** The line of a retry that resumes the session the fault cut off. */
export const RETRY_LINE =
  "A technical problem cut your last turn short. Everything you had already done still stands, so pick up where you left off.";

/** The pauses before the second and the third attempt of a turn. */
export const RETRY_PAUSES_MS: readonly number[] = [15_000, 60_000];

const MAX_REASON = 300;

/** A reason that names no folder of the host, short enough for a line. */
export function failureReason(text: string): string {
  const reason = text
    .replaceAll(REPO_DIR, "the program's folder")
    .replaceAll(homedir(), "~")
    .trim()
    .slice(0, MAX_REASON);
  return reason === "" ? "no reason was given" : reason;
}

/**
 * One attempt of a turn failed in the model session: the SDK threw, the
 * result was not a success, or the session ended without a result.
 * `sessionId` is set when the attempt had started a session, which then
 * holds the turn's message.
 */
export class SessionFailure extends Error {
  override name = "SessionFailure";
  readonly reason: string;
  readonly sessionId: string | undefined;

  constructor(reason: string, sessionId: string | undefined) {
    super(reason);
    this.reason = failureReason(reason);
    this.sessionId = sessionId;
  }
}

/** Every attempt of a seat's turn failed: the seat cannot work now. */
export class SeatDownError extends Error {
  override name = "SeatDownError";
  readonly seatId: string;
  readonly reason: string;
  readonly attempts: number;

  constructor(seatId: string, reason: string, attempts: number) {
    super(
      `${seatId}'s model session failed ${String(attempts)} times in a row: ${reason}`,
    );
    this.seatId = seatId;
    this.reason = reason;
    this.attempts = attempts;
  }
}

export interface RetryOptions {
  pauses: readonly number[];
  /** Waits `ms`, or less when the run stops. */
  wait: (ms: number) => Promise<void>;
  /** The error that stopped the run, if it stopped: no attempt starts after it. */
  stopped: () => Error | undefined;
  /** Runs after a failed attempt, before the pause; see `SessionCall.afterFailedAttempt`. */
  afterFailedAttempt?: () => Promise<void>;
}

/**
 * Runs a turn with `attempt`, and runs it again after a `SessionFailure`,
 * once for each pause. Once an attempt has started a session, the next
 * one resumes it with `RETRY_LINE`, so that nothing the seat did is done
 * twice; before that, it sends `prompt` again. Throws `SeatDownError`
 * when the last attempt fails too, and any other error at once.
 */
export async function withRetries(
  seatId: string,
  prompt: string,
  attempt: (prompt: string) => Promise<string>,
  { pauses, wait, stopped, afterFailedAttempt }: RetryOptions,
): Promise<string> {
  let reached = false;
  let last: SessionFailure | undefined;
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
      if (!(error instanceof SessionFailure)) throw error;
      last = error;
      reached ||= error.sessionId !== undefined;
    }
  }
  throw new SeatDownError(
    seatId,
    last?.reason ?? "no reason was given",
    pauses.length + 1,
  );
}
