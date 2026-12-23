import type { z } from "zod";
import type { FundDb } from "#src/db/types.ts";
import type { BlobStore } from "../blobs/types.ts";
import type { MarketProvider } from "../market/types.ts";
import { ServerError } from "../server-error.ts";
import type { ReportLanguage } from "../trade-log/say-in.ts";
import type { TeamSession, Agent } from "../types.ts";

export interface ToolContext {
  /** During the change, the transaction that commits the change together with its stored answer. During the fetch, the database. */
  db: FundDb;
  /** The `x-fund-agent` header. */
  agentId: string;
  /** The `x-fund-request-id` header of a call whose answer the server keeps; null for any other call. */
  requestId: string | null;
  /** The agent that `agentId` names. Null only for a tool with `knownAgent: false`. */
  agent: Agent | null;
  /** The team session that the `x-fund-team-session` header names. Null when the header is missing. */
  teamSession: TeamSession | null;
  provider: () => MarketProvider;
  /** The fund's blob store; null on a server that has none. */
  blobs: () => BlobStore | null;
  language: ReportLanguage;
  now: Date;
  /** Today's date in the exchange's time zone. */
  today: string;
}

export interface RunnerTool {
  /** `required`: the call must name a team session in `x-fund-team-session`. */
  teamSession: "required" | "optional";
  /** False when the agent in `x-fund-agent` need not be in the roster, as for `open_team_session`, which sends the roster. */
  knownAgent: boolean;
  /** True for a tool that is safe to run again when the runner resends a call, so the server runs every call and stores no answer to replay. */
  reads: boolean;
  /** Validates the input and throws a `ServerError` when it is invalid. Otherwise returns the call to run. */
  prepare: (body: unknown) => ToolCall;
}

/** Runs the call's fetch and returns its change. The change runs on the database or transaction that it is given. */
export type ToolCall = (ctx: ToolContext) => Promise<ToolChange>;
export type ToolChange = (db: FundDb) => Promise<unknown>;

function describeIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => {
      const path = issue.path.map(String).join(".");
      return path === "" ? issue.message : `${path}: ${issue.message}`;
    })
    .join("; ");
}

/**
 * Returns the dotted path of the first string in `value` that has a NUL
 * character (U+0000), or undefined when no string has one. For an object key
 * with a NUL character, it returns the path of the object that holds the key.
 */
function nulAt(value: unknown, path: string): string | undefined {
  if (typeof value === "string") {
    return value.includes("\u0000") ? path : undefined;
  }
  if (typeof value !== "object" || value === null) return undefined;
  for (const [key, item] of Object.entries(value)) {
    if (key.includes("\u0000")) return path;
    const at = nulAt(item, path === "" ? key : `${path}.${key}`);
    if (at !== undefined) return at;
  }
  return undefined;
}

interface ToolOptions {
  teamSession?: RunnerTool["teamSession"];
  knownAgent?: boolean;
  reads?: boolean;
  /** True for a tool whose text goes only to the blob store. The blob store keeps NUL characters, which the database refuses. */
  allowsNul?: boolean;
}

export function tool<S extends z.ZodType>(
  input: S,
  run: (ctx: ToolContext, input: z.output<S>) => Promise<unknown>,
  options: ToolOptions = {},
): RunnerTool {
  return fetchingTool(
    input,
    () => Promise.resolve(),
    (ctx, data) => run(ctx, data),
    options,
  );
}

/**
 * A tool that fetches market data before it makes its change. The fetch runs
 * outside the change's transaction, because `ensurePrices` must not run
 * inside a transaction and a fetch from Yahoo must not hold one open. The
 * fetch stores each row once, so a resend that runs it again duplicates
 * nothing.
 */
export function fetchingTool<S extends z.ZodType, F>(
  input: S,
  fetch: (ctx: ToolContext, input: z.output<S>) => Promise<F>,
  run: (ctx: ToolContext, input: z.output<S>, fetched: F) => Promise<unknown>,
  {
    teamSession = "optional",
    knownAgent = true,
    reads = false,
    allowsNul = false,
  }: ToolOptions = {},
): RunnerTool {
  return {
    teamSession,
    knownAgent,
    reads,
    prepare: (body) => {
      const parsed = input.safeParse(body);
      if (!parsed.success) {
        throw new ServerError(
          400,
          "invalid_input",
          `The input is not valid: ${describeIssues(parsed.error)}.`,
        );
      }
      const nul = allowsNul ? undefined : nulAt(parsed.data, "");
      if (nul !== undefined) {
        throw new ServerError(
          400,
          "not_text",
          `${nul === "" ? "The input" : nul} has a NUL character (U+0000), as a binary file does, and the server keeps only text. Send it again without NUL characters.`,
        );
      }
      return async (ctx) => {
        const fetched = await fetch(ctx, parsed.data);
        return (db) => run({ ...ctx, db }, parsed.data, fetched);
      };
    },
  };
}

/** Returns the agent that makes the call. The handler has already checked that it is in the roster. */
export function agentOf(ctx: ToolContext): Agent {
  if (!ctx.agent) {
    throw new ServerError(
      403,
      "unknown_agent",
      `There is no agent ${ctx.agentId} in the roster.`,
    );
  }
  return ctx.agent;
}

export function teamSessionOf(ctx: ToolContext): TeamSession {
  if (!ctx.teamSession) {
    throw new ServerError(
      400,
      "no_team_session",
      "This tool works only inside a team session, and this call names none. Open the team session first.",
    );
  }
  return ctx.teamSession;
}
