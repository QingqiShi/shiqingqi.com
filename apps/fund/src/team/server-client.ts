import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { readNextDevEnv } from "@tuja/dev-tools/read-next-dev-env";
import { z } from "zod";
import { LOCAL_RUNNER_SECRET_FILE } from "#src/db/dev/local-runner-secret.ts";
import { RUNNER_HEADERS } from "#src/fund/runner/runner-headers.ts";
import type { RunnerToolName } from "#src/fund/runner/runner-tool-inputs.ts";
import { APP_DIR } from "#src/research/research-dir.ts";
import { REPO_DIR } from "./team-folders.ts";

const APP_PORT_OFFSET = 500;

/** The answers that mean the server cannot be reached now, as a network error does. */
const UNREACHABLE = new Set([502, 503, 504]);
const FIRST_PAUSE_MS = 5_000;
const LONGEST_PAUSE_MS = 60_000;

export type ServerAnswer =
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

/** The server's base URL of this worktree's `pnpm dev`, as `fund:runner-secret` prints it. */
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

export interface ServerClientOptions {
  fetch?: typeof fetch;
  now?: () => Date;
  /** A dev tool's clock: every call asks the server to take it as now, which only a development server does. */
  clock?: () => Date;
  /** Waits `ms`; it may end early. */
  pause?: (ms: number) => Promise<void>;
  /** Where the client says that it waits for the server. */
  log?: (line: string) => void;
}

/**
 * Calls the server's runner interface. The program sets the agent and the
 * team session of every call itself, never from a model's input.
 */
export class ServerClient {
  readonly #baseUrl: string;
  readonly #secret: string;
  readonly #fetch: typeof fetch;
  readonly #now: () => Date;
  readonly #clock: (() => Date) | undefined;
  readonly #pause: (ms: number) => Promise<void>;
  readonly #log: (line: string) => void;
  #waitsStopped = false;
  readonly #stopWaits: Promise<void>;
  #onStopWaits: () => void = () => {};
  teamSessionId: string | undefined;

  constructor(
    baseUrl: string,
    secret: string,
    options: ServerClientOptions = {},
  ) {
    this.#baseUrl = baseUrl;
    this.#secret = secret;
    this.#fetch = options.fetch ?? fetch;
    this.#clock = options.clock;
    this.#now = options.now ?? options.clock ?? (() => new Date());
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

  /** Now, as the server takes it for this client's calls. */
  now(): Date {
    return this.#now();
  }

  /** From now on a call that cannot reach the server fails at once, as one that waits does now. */
  stopWaiting(): void {
    this.#waitsStopped = true;
    this.#onStopWaits();
  }

  /**
   * Sends the call, and sends it again while the server cannot be
   * reached (a network error, or 502, 503 or 504), with a pause that grows
   * up to a minute, until an answer comes. Every send of the call has the
   * same request id, so that the server gives it its effect once. Only
   * `stopWaiting()` ends the wait, and the call then fails as it is.
   */
  async call(
    tool: RunnerToolName,
    input: unknown,
    agentId: string,
  ): Promise<ServerAnswer> {
    const headers = {
      ...this.#headers(agentId),
      [RUNNER_HEADERS.request]: randomUUID(),
    };
    const body = JSON.stringify(input ?? {});
    for (
      let pause = FIRST_PAUSE_MS;
      ;
      pause = Math.min(pause * 2, LONGEST_PAUSE_MS)
    ) {
      let answer: ServerAnswer;
      try {
        answer = await this.#send(tool, headers, body);
      } catch (error) {
        if (this.#waitsStopped) throw error;
        await this.#wait(tool, pause, "a network error");
        continue;
      }
      if (answer.ok || !UNREACHABLE.has(answer.status) || this.#waitsStopped) {
        return answer;
      }
      await this.#wait(tool, pause, String(answer.status));
    }
  }

  /**
   * Sends the call one time, with no request id, and waits at most
   * `limitMs` for the answer: it rejects on a network error and when the
   * time is over. For a call that the runner process does not depend on.
   */
  once(
    tool: RunnerToolName,
    input: unknown,
    agentId: string,
    limitMs: number,
  ): Promise<ServerAnswer> {
    return this.#send(
      tool,
      this.#headers(agentId),
      JSON.stringify(input ?? {}),
      AbortSignal.timeout(limitMs),
    );
  }

  #headers(agentId: string): Record<string, string> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.#secret}`,
      "Content-Type": "application/json",
      [RUNNER_HEADERS.agent]: agentId,
    };
    if (this.teamSessionId !== undefined) {
      headers[RUNNER_HEADERS.teamSession] = this.teamSessionId;
    }
    if (this.#clock !== undefined) {
      headers[RUNNER_HEADERS.clock] = this.#clock().toISOString();
    }
    return headers;
  }

  async #send(
    tool: RunnerToolName,
    headers: Record<string, string>,
    body: string,
    signal?: AbortSignal,
  ): Promise<ServerAnswer> {
    const response = await this.#fetch(`${this.#baseUrl}/api/runner/${tool}`, {
      method: "POST",
      headers,
      body,
      signal,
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

  async #wait(tool: RunnerToolName, ms: number, why: string): Promise<void> {
    this.#log(
      `The server cannot be reached (${why} on ${tool}): sending it again in ${String(Math.round(ms / 1000))} s.`,
    );
    await Promise.race([this.#pause(ms), this.#stopWaits]);
  }

  /** As `call`, but throws when the server denies the call. */
  async must(
    tool: RunnerToolName,
    input: unknown,
    agentId: string,
  ): Promise<unknown> {
    const answer = await this.call(tool, input, agentId);
    if (!answer.ok) throw new ServerDenied(tool, answer.status, answer.body);
    return answer.body;
  }
}

const deniedSchema = z.object({ error: z.object({ code: z.string() }) });

export class ServerDenied extends Error {
  readonly tool: RunnerToolName;
  readonly status: number;
  /** The server's code for the denial, when it gave one. */
  readonly code: string | undefined;

  constructor(tool: RunnerToolName, status: number, body: unknown) {
    super(
      `${tool} failed with ${String(status)}: ${JSON.stringify(body).slice(0, 500)}`,
    );
    this.tool = tool;
    this.status = status;
    this.code = deniedSchema.safeParse(body).data?.error.code;
  }
}
