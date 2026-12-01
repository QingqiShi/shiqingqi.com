import type { z } from "zod";
import type { FundDb } from "#src/db/types.ts";
import type { ReportLanguage } from "../journal/say-in.ts";
import type { MarketProvider } from "../market/types.ts";
import { PlatformError } from "../platform-error.ts";
import type { Meeting, Seat } from "../types.ts";

export interface ToolContext {
  db: FundDb;
  /** The `x-fund-seat` header. */
  seatId: string;
  /** The seat of `seatId`; null only for a tool with `knownSeat: false`. */
  seat: Seat | null;
  /** The meeting of the `x-fund-meeting` header, when it is given. */
  meeting: Meeting | null;
  provider: () => MarketProvider;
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
  prepare: (body: unknown) => (ctx: ToolContext) => Promise<unknown>;
}

function describeIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => {
      const path = issue.path.map(String).join(".");
      return path === "" ? issue.message : `${path}: ${issue.message}`;
    })
    .join("; ");
}

export function tool<S extends z.ZodType>(
  input: S,
  run: (ctx: ToolContext, input: z.output<S>) => Promise<unknown>,
  {
    meeting = "optional",
    knownSeat = true,
    reads = false,
  }: {
    meeting?: RunnerTool["meeting"];
    knownSeat?: boolean;
    reads?: boolean;
  } = {},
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
      return (ctx) => run(ctx, parsed.data);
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
