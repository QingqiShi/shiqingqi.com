import { z } from "zod";
import {
  agentSessionId,
  TRANSCRIPT_VERSION,
  transcriptEntry,
} from "./transcript-entry.ts";

/** The most analysts the team has at one time; the fixed seats do not count. */
export const MAX_ANALYSTS = 6;

const day = z.iso.date();
const symbols = z.array(z.string().min(1)).min(1);
const orderStatus = z.enum([
  "proposed",
  "withdrawn",
  "vetoed",
  "dropped",
  "open",
  "filled",
  "expired",
  "cancelled",
]);

/**
 * Given when the runner did not see which seat changed a file: the seats of
 * which one did, none when it cannot narrow it. The version then has no author.
 */
const authorAmong = z.array(z.string().min(1)).optional();
/** The version of the file that the runner's folder took from the platform. */
const folderHolds = z.number().int().positive().optional();

export interface RunnerToolInput {
  /** What the tool does, for the model that calls it. */
  description: string;
  input: z.ZodObject;
}

/**
 * The input of each tool of the runner interface, with what it does. The
 * route checks a call against it, and the runner gives it to the seats, so
 * this file reaches no database code.
 */
export const RUNNER_TOOL_INPUTS = {
  open_meeting: {
    description:
      "Starts the team's work with the fixed seats of the roster: carries on the latest session when it did not close, else begins a new one, dated today in New York. Gives back the session and the team on it. An analyst in the roster is added once and never changed: analysts join when the portfolio manager hires them. dailyStartAt, given only by a start of the daily job, is the instant of its time today: when a session began at or after it, nothing is done and the answer is alreadyBegan; else a new session begins, and a latest session that did not close ends as it stands.",
    input: z.strictObject({
      dailyStartAt: z.iso.datetime({ offset: true }).optional(),
      roster: z
        .array(
          z.strictObject({
            id: z.string().min(1),
            role: z.string().min(1),
            name: z.string().optional(),
            brief: z.string().optional(),
          }),
        )
        .min(1),
    }),
  },
  interrupt_meeting: {
    description:
      "Marks the session as cut off. note says why. unsolved lists each seat that could not work and was still down when the run stopped, with the reason.",
    input: z.strictObject({
      note: z.string().default(""),
      unsolved: z
        .array(
          z.strictObject({
            seatId: z.string().min(1),
            reason: z.string().min(1),
          }),
        )
        .default([]),
    }),
  },
  close_meeting: {
    description:
      "Ends the session. Approvals, vetoes and cancellations took effect when they were made; a proposal the risk officer has not signed keeps waiting. minutes is the portfolio manager's minutes file, or null when it wrote none. unsolved lists each seat that could not work and was still down at the end, with the reason.",
    input: z.strictObject({
      minutes: z.string().nullable(),
      usage: z.json().optional(),
      unsolved: z
        .array(
          z.strictObject({
            seatId: z.string().min(1),
            reason: z.string().min(1),
          }),
        )
        .default([]),
    }),
  },
  list_meetings: {
    description:
      "Lists every session of the team's work, in the order they began, with its id, date, start time, status, name in the files (key) and minutes. read_record gives its record.",
    input: z.strictObject({}),
  },
  session_work: {
    description:
      "Returns what the book shows that the calling seat did in a session: the orders it proposed, with their status now, the orders it signed off, the reminders it set, with their status now, and the reminders it cancelled.",
    input: z.strictObject({ meetingId: z.uuid() }),
  },
  report_start_failure: {
    description:
      "Tells the site that the program started and no session came of it, with the reason, so that the Desk shows it until a session begins or is carried on.",
    input: z.strictObject({ reason: z.string().min(1) }),
  },
  report_timeline: {
    description:
      "Gives the site lines of the program's timeline of this session (turns, tool calls and the floor, with no text), so that the page of a running session shows who is at work. run is the instant at which this run of the program started its timeline, and line the number of the line in the run, from 0. A line the site already has is left as it is.",
    input: z.strictObject({
      run: z.iso.datetime({ offset: true }),
      lines: z
        .array(
          z.strictObject({
            line: z.number().int().min(0).max(2_147_483_647),
            at: z.iso.datetime({ offset: true }),
            seat: z.string().min(1).max(200).optional(),
            event: z.string().min(1).max(64),
            fields: z.record(
              z.string().max(64),
              z.union([
                z.string().max(200),
                z.number(),
                z.boolean(),
                z.array(z.union([z.string().max(200), z.number()])).max(5_000),
              ]),
            ),
          }),
        )
        .min(1)
        .max(500),
    }),
  },
  report_transcript: {
    description:
      "Gives the site a part of the transcript of one of the calling seat's agent sessions in this session: the entries of its lines from fromLine up to toLine, not included, each with the number of its line. A part from a line that the site already has is left as it is. The answer's toLine is the line up to which the site now has the agent session's transcript from fromLine on.",
    input: z.strictObject({
      v: z.literal(TRANSCRIPT_VERSION),
      agentSessionId,
      fromLine: z.number().int().min(0).max(2_147_483_647),
      toLine: z.number().int().min(1).max(2_147_483_647),
      entries: z.array(transcriptEntry).max(100_000),
    }),
  },
  refresh_data: {
    description:
      "Fetches the latest prices, dividends and stock splits, either for everything in the portfolio or for the symbols you name.",
    input: z.strictObject({ symbols: symbols.optional() }),
  },
  add_to_record: {
    description:
      "Adds an entry to the record of this session. Entries cannot be changed or removed afterwards.",
    input: z.strictObject({
      kind: z.string(),
      body: z.string(),
      toSeats: z.array(z.string().min(1)).optional(),
      toEveryone: z.boolean().optional(),
    }),
  },
  read_record: {
    description:
      "Returns the record of a session, every entry in order: this session's by default, or another one's by its id. With after, only the entries after that position.",
    input: z.strictObject({
      meetingId: z.uuid().optional(),
      after: z.number().int().min(0).max(2_147_483_647).optional(),
    }),
  },
  read_all_files: {
    description:
      "Returns the latest version of every team file, each with the sha256 of its content. held gives, by path, the sha256 of what the program's folders hold: a file with that content comes without its content.",
    input: z.strictObject({
      held: z.record(z.string(), z.string().length(64)).optional(),
    }),
  },
  write_file: {
    description:
      "Saves a new version of a team file. thesis.md is the fund's investment thesis and playbook.md the playbook, and only the portfolio manager can write them; risk-policy.md is the risk policy and can be written only by the risk officer. Name any other file as you see fit, for example research/AAPL.md. Every version is kept.",
    input: z.strictObject({
      path: z.string(),
      content: z.string(),
      reason: z.string().default(""),
      authorAmong,
      folderHolds,
    }),
  },
  delete_file: {
    description: "Deletes a team file. Its earlier versions remain readable.",
    input: z.strictObject({
      path: z.string(),
      reason: z.string().default(""),
      authorAmong,
      folderHolds,
    }),
  },
  set_reminder: {
    description:
      "Sets a reminder for a date, for yourself or a colleague. From that date it is due, and it stays due until someone cancels it with cancel_reminder; get_reminders lists them, and the portfolio manager is told how many are due when the team starts work.",
    input: z.strictObject({
      seat: z.string().min(1).optional(),
      dueOn: day,
      body: z.string(),
    }),
  },
  cancel_reminder: {
    description: "Cancels a reminder. Give the reason.",
    input: z.strictObject({ id: z.uuid(), note: z.string() }),
  },
  get_status: {
    description:
      "Returns where the fund stands now: the date in New York, the net asset value (nav) and the close it is as of, cash, each holding with its lots (cost, market value and the date from which each lot can be sold), stock splits not yet applied to the holdings, every order that is open or waits for the risk officer's sign-off (one line each, with its id, status and the shares filled so far), how many notes the trading desk has left on orders since the previous session began (get_orders has them), and your reminders, each marked when it is due.",
    input: z.strictObject({}),
  },
  get_reminders: {
    description:
      "Lists the reminders of everyone on the team that no one has cancelled, by due date, with whom each is for, who set it and whether it is due. Give due: true for only those that are due.",
    input: z.strictObject({ due: z.boolean().optional() }),
  },
  get_orders: {
    description:
      "Returns orders with their full rationale, plan if unfilled and the risk officer's decision, newest first, each with its estimated commission, its fills so far and every note from the trading desk on it. An open order can fill in parts: what has not filled stays open until it fills, its expiry date passes or it is cancelled. An order with no fill recorded has not filled. Filter by status, symbol or session: meetingId gives the orders proposed in that session; ofMeeting gives those, the orders of earlier sessions that the risk officer decided in it, and every order that waits for a sign-off. An order whose expiry date has passed is expired.",
    input: z.strictObject({
      status: z.array(orderStatus).optional(),
      meetingId: z.uuid().optional(),
      ofMeeting: z.uuid().optional(),
      symbol: z.string().min(1).optional(),
    }),
  },
  get_trade_log: {
    description:
      "Returns the trade log, newest first: fills, expired orders, dividends, stock splits and spin-offs, data corrections, and decisions with their reasons. Filter by symbol and by date (from, before).",
    input: z.strictObject({
      symbol: z.string().min(1).optional(),
      from: day.optional(),
      before: day.optional(),
    }),
  },
  get_bars: {
    description:
      "Returns daily price bars (open, high, low, close, volume) for the symbols you name, as traded on each date, together with their dividends and stock splits. By default the data runs up to the latest close.",
    input: z.strictObject({
      symbols,
      from: day.optional(),
      before: day.optional(),
      sessions: z.number().int().positive().optional(),
    }),
  },
  get_dividends: {
    description:
      "Returns the dividends of the symbols you name, as paid on each date.",
    input: z.strictObject({
      symbols,
      from: day.optional(),
      before: day.optional(),
    }),
  },
  correct_data: {
    description:
      "Corrects a price bar, dividend or stock split that is wrong in the data; give your evidence. The original value is kept, and the correction applies everywhere, including the valuation of the portfolio.",
    input: z.strictObject({
      kind: z.enum(["bar", "dividend", "split"]),
      symbol: z.string().min(1),
      date: day,
      field: z.string().min(1),
      value: z.number(),
      basis: z.string(),
    }),
  },
  list_corrections: {
    description:
      "Lists the corrections made to the data, with what was changed, the evidence and who made it. Filter by kind, symbol and status (all of them by default).",
    input: z.strictObject({
      kind: z.enum(["bar", "dividend", "split"]).optional(),
      symbols: symbols.optional(),
      status: z.enum(["active", "revoked", "all"]).optional(),
    }),
  },
  propose_order: {
    description:
      "Proposes a limit order. Give the side, the number of whole shares, the limit price, the expiry date, what you will do if it does not fill, and your rationale. A buy needs a price of the symbol from the market data source. An order cannot be amended once proposed, only cancelled. It goes to the risk officer and is live as soon as they approve it; until then it waits for them, until they sign it, you cancel it or its expiry date passes.",
    input: z.strictObject({
      symbol: z.string().min(1),
      side: z.enum(["buy", "sell"]),
      quantity: z.number(),
      limitPrice: z.number(),
      validUntil: day,
      unfilledPlan: z.string(),
      rationale: z.string(),
    }),
  },
  sign_off: {
    description:
      "Approves or vetoes an order that waits for your sign-off, whenever it was proposed; give your reasons. An order you approve is live at once, so an approval is checked against the fund's rules again, on today's cash and holdings. An order waits for you until you sign it, the portfolio manager cancels it or its expiry date passes.",
    input: z.strictObject({
      orderId: z.uuid(),
      verdict: z.enum(["approve", "veto"]),
      note: z.string().default(""),
    }),
  },
  hire_analyst: {
    description:
      "Hires an analyst onto the team. They start work when you send them their first assignment. name is what the team will call them, usually their job title. brief is their job description, written to them in your own words: what they cover, what you want from them and how they work with you. They get it word for word, alongside the fund's mandate and the standards every analyst here works to.",
    input: z.strictObject({
      name: z.string().min(1).max(100),
      brief: z.string().min(1),
    }),
  },
  dismiss_analyst: {
    description:
      "Lets an analyst go, effective at once: they take on no more work and can't be messaged. Their files and everything they wrote stay on file. Give their id and the reason.",
    input: z.strictObject({
      analyst: z.string().min(1),
      reason: z.string().min(1),
    }),
  },
  cancel_order: {
    description:
      "Cancels an order at once, whenever it was proposed: one that waits for the risk officer's sign-off, or one that is open. Give the reason.",
    input: z.strictObject({ orderId: z.uuid(), reason: z.string() }),
  },
} satisfies Record<string, RunnerToolInput>;

export type RunnerToolName = keyof typeof RUNNER_TOOL_INPUTS;
