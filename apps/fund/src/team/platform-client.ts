import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { readNextDevEnv } from "@tuja/dev-tools/read-next-dev-env";
import { LOCAL_RUNNER_SECRET_FILE } from "#src/db/dev/local-runner-secret.ts";
import { exchangeDate } from "#src/fund/market/exchange-date.ts";
import { RUNNER_HEADERS } from "#src/fund/runner/runner-headers.ts";
import type { RunnerToolName } from "#src/fund/runner/runner-tool-inputs.ts";
import { APP_DIR } from "#src/research/research-dir.ts";
import { REPO_DIR } from "./team-folders.ts";

const APP_PORT_OFFSET = 500;

/** The answers that mean the platform cannot be reached now, as a network error does. */
const UNREACHABLE = new Set([502, 503, 504]);
const FIRST_PAUSE_MS = 5_000;
const LONGEST_PAUSE_MS = 60_000;

export type PlatformAnswer =
  { ok: true; body: unknown } | { ok: false; status: number; body: unknown };

/** The port of this worktree at `offset`, as `scripts/get-worktree-port.mjs` gives it. */
export function worktreePort(offset: number): number {
  return Number(
    execFileSync(
      process.execPath,
      [path.join(REPO_DIR, "scripts/get-worktree-port.mjs"), String(offset)],
      { encoding: "utf8" },
    ).trim(),
  );
}

/** The platform's base URL of this worktree's `pnpm dev`, as `fund:runner-secret` prints it. */
export function localBaseUrl(): string {
  return `http://localhost:${String(worktreePort(APP_PORT_OFFSET))}`;
}

/** The runner secret, found as `fund:runner-secret` finds it. It stays in this process. */
export function runnerSecret(env: Partial<Record<string, string>>): string {
  if (env.FUND_RUNNER_SECRET) return env.FUND_RUNNER_SECRET;
  if (existsSync(LOCAL_RUNNER_SECRET_FILE)) {
    const secret = readFileSync(LOCAL_RUNNER_SECRET_FILE, "utf8").trim();
    if (secret !== "") return secret;
  }
  throw new Error(
    "There is no runner secret: start `pnpm dev` in apps/fund once, or set FUND_RUNNER_SECRET.",
  );
}

/** The host's environment as `next dev` of the app sees it. */
export function appEnv(): Partial<Record<string, string>> {
  return readNextDevEnv(APP_DIR);
}

export interface PlatformClientOptions {
  fetch?: typeof fetch;
  now?: () => Date;
  /** Waits `ms`; it may end early. */
  pause?: (ms: number) => Promise<void>;
  /** Where the client says that it waits for the platform. */
  log?: (line: string) => void;
}

function newYorkDate(instant: Date): string {
  return exchangeDate(instant, "America/New_York");
}

/**
 * Calls the platform's runner interface. The program sets the seat and the
 * meeting from the session, never from a model's input.
 */
export class PlatformClient {
  readonly #baseUrl: string;
  readonly #secret: string;
  readonly #fetch: typeof fetch;
  readonly #now: () => Date;
  readonly #pause: (ms: number) => Promise<void>;
  readonly #log: (line: string) => void;
  #waitsStopped = false;
  readonly #stopWaits: Promise<void>;
  #onStopWaits: () => void = () => {};
  meetingId: string | undefined;
  /** The date of the meeting: a wait for the platform ends when it is no longer this date in New York. */
  meetingDate: string | undefined;

  constructor(
    baseUrl: string,
    secret: string,
    options: PlatformClientOptions = {},
  ) {
    this.#baseUrl = baseUrl;
    this.#secret = secret;
    this.#fetch = options.fetch ?? fetch;
    this.#now = options.now ?? (() => new Date());
    this.#pause =
      options.pause ??
      ((ms) =>
        new Promise((resolve) => {
          setTimeout(resolve, ms);
        }));
    this.#log = options.log ?? (() => {});
    this.#stopWaits = new Promise((resolve) => {
      this.#onStopWaits = resolve;
    });
  }

  /** From now on a call that cannot reach the platform fails at once, as one that waits does now. */
  stopWaiting(): void {
    this.#waitsStopped = true;
    this.#onStopWaits();
  }

  /**
   * Sends the call, and sends it again while the platform cannot be
   * reached (a network error, or 502, 503 or 504), with a pause that grows
   * up to a minute, until an answer comes. Every send of the call has the
   * same request id, so that the platform gives it its effect once. The
   * wait ends, and the call fails as it is, when it is no longer the
   * meeting's date in New York (the date of the first send before the open).
   */
  async call(
    tool: RunnerToolName,
    input: unknown,
    seatId: string,
  ): Promise<PlatformAnswer> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.#secret}`,
      "Content-Type": "application/json",
      [RUNNER_HEADERS.seat]: seatId,
      [RUNNER_HEADERS.request]: randomUUID(),
    };
    if (this.meetingId !== undefined) {
      headers[RUNNER_HEADERS.meeting] = this.meetingId;
    }
    const day = this.meetingDate ?? newYorkDate(this.#now());
    const body = JSON.stringify(input ?? {});
    for (
      let pause = FIRST_PAUSE_MS;
      ;
      pause = Math.min(pause * 2, LONGEST_PAUSE_MS)
    ) {
      let answer: PlatformAnswer;
      try {
        answer = await this.#send(tool, headers, body);
      } catch (error) {
        if (!this.#mayWait(day)) throw error;
        await this.#wait(tool, pause, "a network error");
        continue;
      }
      if (answer.ok || !UNREACHABLE.has(answer.status) || !this.#mayWait(day)) {
        return answer;
      }
      await this.#wait(tool, pause, String(answer.status));
    }
  }

  async #send(
    tool: RunnerToolName,
    headers: Record<string, string>,
    body: string,
  ): Promise<PlatformAnswer> {
    const response = await this.#fetch(`${this.#baseUrl}/api/runner/${tool}`, {
      method: "POST",
      headers,
      body,
    });
    const text = await response.text();
    let parsed: unknown = text;
    try {
      parsed = JSON.parse(text);
    } catch {
      // A body that is not JSON stays text.
    }
    return response.ok
      ? { ok: true, body: parsed }
      : { ok: false, status: response.status, body: parsed };
  }

  #mayWait(day: string): boolean {
    return !this.#waitsStopped && newYorkDate(this.#now()) === day;
  }

  async #wait(tool: RunnerToolName, ms: number, why: string): Promise<void> {
    this.#log(
      `The platform cannot be reached (${why} on ${tool}): sending it again in ${String(Math.round(ms / 1000))} s.`,
    );
    await Promise.race([this.#pause(ms), this.#stopWaits]);
  }

  /** As `call`, but throws when the platform refuses. */
  async must(
    tool: RunnerToolName,
    input: unknown,
    seatId: string,
  ): Promise<unknown> {
    const answer = await this.call(tool, input, seatId);
    if (!answer.ok) {
      throw new Error(
        `${tool} failed with ${String(answer.status)}: ${JSON.stringify(answer.body).slice(0, 500)}`,
      );
    }
    return answer.body;
  }
}
