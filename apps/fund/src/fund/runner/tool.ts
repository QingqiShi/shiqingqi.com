import type { z } from "zod";
import type { FundDb } from "#src/db/types.ts";
import type { BlobStore } from "../blobs/types.ts";
import type { MarketProvider } from "../market/types.ts";
import { ServerError } from "../server-error.ts";
import type { ReportLanguage } from "../trade-log/say-in.ts";
import type { TeamSession, Agent } from "../types.ts";

export interface ToolContext {
  /** In a change, the transaction that commits the change with its kept answer; in a fetch, the database. */
  db: FundDb;
  /** The `x-fund-agent` header. */
  agentId: string;
  /** The agent of `agentId`; null only for a tool with `knownAgent: false`. */
  agent: Agent | null;
  /** The team session of the `x-fund-team-session` header, when it is given. */
  teamSession: TeamSession | null;
  provider: () => MarketProvider;
  /** The fund's blob store; null on a server that has none. */
  blobs: () => BlobStore | null;
  language: ReportLanguage;
  now: Date;
  /** Today's date at the exchange. */
  today: string;
}

export interface RunnerTool {
  /** `required`: the call must name a team session in `x-fund-team-session`. */
  teamSession: "required" | "optional";
  /** False only for the tool that brings the roster itself. */
  knownAgent: boolean;
  /** True for a tool that changes nothing of the fund, so that a resend may simply run it again. */
  reads: boolean;
  /** Reads the input, or denies it; then gives the call to run. */
  prepare: (body: unknown) => ToolCall;
}

/** Runs the call's fetch, then gives its change, which runs on the database or transaction that it is given. */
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
 * Where the first string of `value` with a NUL character (U+0000) is, as a
 * dotted path, or undefined when no string has one.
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
  /** True for a tool whose text goes only to the blob store, which keeps a NUL character that the database refuses. */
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
 * A tool that fetches market data before its change. The fetch runs outside
 * the change's transaction, because `ensurePrices` must not run inside one
 * and a fetch from Yahoo must not hold one open. It stores each row once, so
 * a resend that runs it again repeats nothing.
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

/** The agent that calls. The handler has checked that it is in the roster. */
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
