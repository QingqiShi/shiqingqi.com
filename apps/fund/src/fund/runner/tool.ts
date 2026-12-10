import type { z } from "zod";
import type { FundDb } from "#src/db/types.ts";
import type { BlobStore } from "../blobs/types.ts";
import type { MarketProvider } from "../market/types.ts";
import { PlatformError } from "../platform-error.ts";
import type { ReportLanguage } from "../trade-log/say-in.ts";
import type { Meeting, Seat } from "../types.ts";

export interface ToolContext {
  /** In a change, the transaction that commits the change with its kept answer; in a fetch, the database. */
  db: FundDb;
  /** The `x-fund-seat` header. */
  seatId: string;
  /** The seat of `seatId`; null only for a tool with `knownSeat: false`. */
  seat: Seat | null;
  /** The meeting of the `x-fund-meeting` header, when it is given. */
  meeting: Meeting | null;
  provider: () => MarketProvider;
  /** The fund's blob store; null on a server that has none. */
  blobs: () => BlobStore | null;
  language: ReportLanguage;
  now: Date;
  /** Today's date at the exchange. */
  today: string;
}

export interface RunnerTool {
  /** `required`: the call must name a meeting in `x-fund-meeting`. */
  meeting: "required" | "optional";
  /** False only for the tool that brings the roster itself. */
  knownSeat: boolean;
  /** True for a tool that changes nothing of the fund, so that a resend may simply run it again. */
  reads: boolean;
  /** Reads the input, or refuses it; then gives the call to run. */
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
  meeting?: RunnerTool["meeting"];
  knownSeat?: boolean;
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
    meeting = "optional",
    knownSeat = true,
    reads = false,
    allowsNul = false,
  }: ToolOptions = {},
): RunnerTool {
  return {
    meeting,
    knownSeat,
    reads,
    prepare: (body) => {
      const parsed = input.safeParse(body);
      if (!parsed.success) {
        throw new PlatformError(
          400,
          "invalid_input",
          `The input is not valid: ${describeIssues(parsed.error)}.`,
        );
      }
      const nul = allowsNul ? undefined : nulAt(parsed.data, "");
      if (nul !== undefined) {
        throw new PlatformError(
          400,
          "not_text",
          `${nul === "" ? "The input" : nul} has a NUL character (U+0000), as a binary file does, and the platform keeps only text. Send it again without NUL characters.`,
        );
      }
      return async (ctx) => {
        const fetched = await fetch(ctx, parsed.data);
        return (db) => run({ ...ctx, db }, parsed.data, fetched);
      };
    },
  };
}

/** The seat that calls. The handler has checked that it is in the roster. */
export function seatOf(ctx: ToolContext): Seat {
  if (!ctx.seat) {
    throw new PlatformError(
      403,
      "unknown_seat",
      `There is no seat ${ctx.seatId} in the roster.`,
    );
  }
  return ctx.seat;
}

export function meetingOf(ctx: ToolContext): Meeting {
  if (!ctx.meeting) {
    throw new PlatformError(
      400,
      "no_meeting",
      "This tool works only inside a meeting, and this call names none. Open the meeting first.",
    );
  }
  return ctx.meeting;
}
