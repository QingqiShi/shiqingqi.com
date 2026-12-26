import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { harnessValuesAnswer } from "@tuja/agent-harness/harness-values-answer";
import type { HarnessValues } from "@tuja/agent-harness/types";
import { readNextDevEnv } from "@tuja/dev-tools/read-next-dev-env";
import { z } from "zod";
import { LOCAL_RUNNER_SECRET_FILE } from "#src/db/dev/local-runner-secret.ts";
import { RUNNER_HEADERS } from "#src/fund/runner/runner-headers.ts";
import type { RunnerToolName } from "#src/fund/runner/runner-tool-inputs.ts";
import { APP_DIR } from "#src/research/research-dir.ts";
import type { PageAccess } from "./photograph-pages.ts";
import { REPO_DIR } from "./team-folders.ts";

const APP_PORT_OFFSET = 500;

/** The statuses that mean the server cannot be reached for now, like a network error. */
const UNREACHABLE = new Set([502, 503, 504]);
const FIRST_PAUSE_MS = 5_000;
const LONGEST_PAUSE_MS = 60_000;
const VALUES_LIMIT_MS = 20_000;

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

/** The base URL of this worktree's `pnpm dev` server, as `fund:runner-secret` prints it. */
export function localBaseUrl(): string {
  return `http://localhost:${String(worktreePort(APP_PORT_OFFSET))}`;
}

/** The runner secret, found the way `fund:runner-secret` finds it. It stays in this process. */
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

/** The environment variables that the app's `next dev` sees. */
export function appEnv(): Partial<Record<string, string>> {
  return readNextDevEnv(APP_DIR);
}

export interface ServerClientOptions {
  fetch?: typeof fetch;
  now?: () => Date;
  /** A dev tool's clock. Every call asks the server to treat this time as now, and only a development server does. */
  clock?: () => Date;
  /** Waits `ms` milliseconds, and may return early. */
  pause?: (ms: number) => Promise<void>;
  /** Receives the lines that the client logs when it waits for the server. */
  log?: (line: string) => void;
}

/**
 * Calls the server's runner API. The runner sets the agent and the team
 * session of every call itself, never from a model's input.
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

  /** The time that the server treats as now for this client's calls. */
  now(): Date {
    return this.#now();
  }

  /** What a browser needs to open the pages of the server. */
  pageAccess(): PageAccess {
    return {
      baseUrl: this.#baseUrl,
      authorization: `Bearer ${this.#secret}`,
    };
  }

  /**
   * The portfolio manager's words and choices. It waits for the server as
   * `call` does, and throws when the server cannot give them: without them,
   * no agent may work.
   */
  async harnessValues(): Promise<HarnessValues> {
    const response = await this.#untilReached("harness-values", () =>
      this.#fetch(`${this.#baseUrl}/api/runner/harness-values`, {
        headers: { Authorization: `Bearer ${this.#secret}` },
        signal: AbortSignal.timeout(VALUES_LIMIT_MS),
      }),
    );
    if (!response.ok) {
      throw new Error(
        `The server could not give the agents' prompts, tools and skills (status ${String(response.status)}).`,
      );
    }
    return harnessValuesAnswer.parse(await response.json()).values;
  }

  /** Ends the waits that are in progress. From now on, a call that cannot reach the server fails at once instead of waiting. */
  stopWaiting(): void {
    this.#waitsStopped = true;
    this.#onStopWaits();
  }

  /**
   * Sends the call. While the server cannot be reached (a network error, or
   * status 502, 503 or 504), sends it again after a pause that starts at 5
   * seconds and doubles up to 60 seconds, until an answer comes. Every send
   * of the call has the same request id, so that the server applies the call
   * only once. Only `stopWaiting()` ends the wait, and the call then fails
   * with the error or status of its last send.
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
    return this.#untilReached(tool, () => this.#send(tool, headers, body));
  }

  async #untilReached<T extends { ok: true } | { ok: boolean; status: number }>(
    name: string,
    send: () => Promise<T>,
  ): Promise<T> {
    for (
      let pause = FIRST_PAUSE_MS;
      ;
      pause = Math.min(pause * 2, LONGEST_PAUSE_MS)
    ) {
      let answer: T;
      try {
        answer = await send();
      } catch (error) {
        if (this.#waitsStopped) throw error;
        await this.#wait(name, pause, "a network error");
        continue;
      }
      if (
        !("status" in answer) ||
        !UNREACHABLE.has(answer.status) ||
        this.#waitsStopped
      ) {
        return answer;
      }
      await this.#wait(name, pause, String(answer.status));
    }
  }

  /**
   * Sends the call once, with no request id, and waits at most `limitMs` for
   * the answer. It rejects on a network error and when the time runs out.
   * Use it for a call that the runner process does not depend on.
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

  async #wait(name: string, ms: number, why: string): Promise<void> {
    this.#log(
      `The server cannot be reached (${why} on ${name}): sending it again in ${String(Math.round(ms / 1000))} s.`,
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
