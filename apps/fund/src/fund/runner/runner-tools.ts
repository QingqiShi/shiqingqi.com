import { getStatus } from "../book/get-status.ts";
import { getInvestorNotes } from "../desk/get-investor-notes.ts";
import { checkFilePath } from "../files/check-file-path.ts";
import { deleteFile } from "../files/delete-file.ts";
import { putFileContent } from "../files/put-file-content.ts";
import { readAllFiles } from "../files/read-all-files.ts";
import { requireFileBlobs } from "../files/require-file-blobs.ts";
import { requireFileWriter } from "../files/require-file-writer.ts";
import { writeStoredFile } from "../files/write-file.ts";
import { addDays } from "../ledger/add-days.ts";
import { defaultReadStart } from "../market/default-read-start.ts";
import { getDividends } from "../market/get-dividends.ts";
import { getSplits } from "../market/get-splits.ts";
import {
  pricesForRead,
  pricesFromSource,
  type PricesRead,
} from "../market/prices-for-read.ts";
import { refreshMarketData } from "../market/refresh-market-data.ts";
import { sourceBars } from "../market/source-bars.ts";
import { tradingDaysStart } from "../market/trading-days-start.ts";
import { closeMeeting } from "../meetings/close-meeting.ts";
import { interruptMeeting } from "../meetings/interrupt-meeting.ts";
import { listMeetings } from "../meetings/list-meetings.ts";
import { openMeeting } from "../meetings/open-meeting.ts";
import { reportStartFailure } from "../meetings/report-start-failure.ts";
import { PlatformError } from "../platform-error.ts";
import { addToRecord } from "../record/add-to-record.ts";
import { readRecord } from "../record/read-record.ts";
import { sessionWork } from "../record/session-work.ts";
import { cancelReminder } from "../reminders/cancel-reminder.ts";
import { setReminder } from "../reminders/set-reminder.ts";
import { teamReminders } from "../reminders/team-reminders.ts";
import { dismissAnalyst, hireAnalyst } from "../seats/hire-analyst.ts";
import { requireRole } from "../seats/require-role.ts";
import { reportTimeline } from "../timeline/report-timeline.ts";
import { cancelOrder } from "../trading/cancel-order.ts";
import { getOrders, withEstimatedCommission } from "../trading/get-orders.ts";
import { getTradeLog } from "../trading/get-trade-log.ts";
import {
  fetchOrderPrice,
  proposeFetchedOrder,
} from "../trading/propose-order.ts";
import { signOff } from "../trading/sign-off.ts";
import { reportTranscript } from "../transcripts/report-transcript.ts";
import {
  RUNNER_TOOL_INPUTS,
  type RunnerToolName,
} from "./runner-tool-inputs.ts";
import {
  fetchingTool,
  meetingOf,
  seatOf,
  tool,
  type RunnerTool,
  type ToolContext,
} from "./tool.ts";

/** The date that reads stop before by default: tomorrow, so that they run up to the latest close. */
function readsBefore(ctx: ToolContext): string {
  return addDays(ctx.today, 1);
}

/** Fetches what a read of prices needs and is not stored. */
function fetchForRead(
  ctx: ToolContext,
  symbolList: readonly string[],
  range: { before: string; from: string },
): Promise<PricesRead> {
  return pricesForRead(ctx.db, {
    provider: ctx.provider(),
    now: ctx.now,
    wants: symbolList.map((symbol) => ({ symbol, ...range })),
  });
}

function byKey<T>(map: ReadonlyMap<string, T>): Record<string, T> {
  return Object.fromEntries(map);
}

export const RUNNER_TOOLS: Record<RunnerToolName, RunnerTool> = {
  open_meeting: tool(
    RUNNER_TOOL_INPUTS.open_meeting.input,
    async (ctx, input) => {
      if (!input.roster.some((seat) => seat.id === ctx.seatId)) {
        throw new PlatformError(
          403,
          "unknown_seat",
          `The seat that opens the meeting, ${ctx.seatId}, is not in the roster it sends.`,
        );
      }
      return openMeeting(ctx.db, {
        roster: input.roster.map((seat) => ({
          id: seat.id,
          role: seat.role,
          name: seat.name ?? seat.id,
          brief: seat.brief,
        })),
        language: ctx.language,
        dailyStartAt:
          input.dailyStartAt === undefined
            ? undefined
            : new Date(input.dailyStartAt),
        now: ctx.now,
      });
    },
    { knownSeat: false },
  ),

  interrupt_meeting: tool(
    RUNNER_TOOL_INPUTS.interrupt_meeting.input,
    (ctx, input) =>
      interruptMeeting(ctx.db, meetingOf(ctx).id, input.note, {
        unsolved: input.unsolved,
        now: ctx.now,
      }),
    { meeting: "required" },
  ),

  close_meeting: tool(
    RUNNER_TOOL_INPUTS.close_meeting.input,
    (ctx, input) =>
      closeMeeting(ctx.db, meetingOf(ctx).id, {
        minutes: input.minutes,
        usage: input.usage ?? null,
        unsolved: input.unsolved,
        language: ctx.language,
        now: ctx.now,
      }),
    { meeting: "required" },
  ),

  list_meetings: tool(
    RUNNER_TOOL_INPUTS.list_meetings.input,
    async (ctx) => ({ meetings: await listMeetings(ctx.db) }),
    { reads: true },
  ),

  session_work: tool(
    RUNNER_TOOL_INPUTS.session_work.input,
    (ctx, input) =>
      sessionWork(ctx.db, {
        meetingId: input.meetingId,
        seatId: seatOf(ctx).id,
        now: ctx.now,
      }),
    { reads: true },
  ),

  report_start_failure: tool(
    RUNNER_TOOL_INPUTS.report_start_failure.input,
    (ctx, input) =>
      reportStartFailure(ctx.db, { reason: input.reason, now: ctx.now }),
    { knownSeat: false },
  ),

  report_timeline: tool(
    RUNNER_TOOL_INPUTS.report_timeline.input,
    (ctx, input) => reportTimeline(ctx.db, meetingOf(ctx).id, input),
    { meeting: "required", knownSeat: false },
  ),

  report_transcript: tool(
    RUNNER_TOOL_INPUTS.report_transcript.input,
    (ctx, { agentSessionId, fromLine, toLine, entries }) =>
      reportTranscript(ctx.db, ctx.blobs(), {
        meetingId: meetingOf(ctx).id,
        seat: seatOf(ctx).id,
        chunk: { agentSessionId, fromLine, toLine, entries },
      }),
    // A resend keeps nothing twice by itself, and a blob must not be put inside the claim's transaction, which would leave it unnamed on a rollback.
    { meeting: "required", reads: true, allowsNul: true },
  ),

  refresh_data: fetchingTool(
    RUNNER_TOOL_INPUTS.refresh_data.input,
    (ctx, input) =>
      refreshMarketData(ctx.db, {
        now: ctx.now,
        provider: ctx.provider(),
        symbols: input.symbols,
      }),
    (_ctx, _input, summary) => Promise.resolve(summary),
  ),

  add_to_record: tool(
    RUNNER_TOOL_INPUTS.add_to_record.input,
    (ctx, input) =>
      addToRecord(ctx.db, {
        meetingId: meetingOf(ctx).id,
        seat: seatOf(ctx),
        kind: input.kind,
        toSeats: input.toSeats,
        toEveryone: input.toEveryone,
        body: input.body,
      }),
    { meeting: "required" },
  ),

  read_record: tool(
    RUNNER_TOOL_INPUTS.read_record.input,
    (ctx, input) =>
      readRecord(ctx.db, {
        meetingId: input.meetingId ?? meetingOf(ctx).id,
        after: input.after,
      }),
    { reads: true },
  ),

  read_all_files: tool(
    RUNNER_TOOL_INPUTS.read_all_files.input,
    async (ctx, input) => ({
      files: await readAllFiles(
        ctx.db,
        requireFileBlobs(ctx.blobs()),
        ctx.meeting?.id ?? null,
        input.held,
      ),
    }),
    { reads: true },
  ),

  write_file: fetchingTool(
    RUNNER_TOOL_INPUTS.write_file.input,
    (ctx, input) => {
      requireFileWriter(seatOf(ctx), checkFilePath(input.path));
      return putFileContent(
        ctx.db,
        requireFileBlobs(ctx.blobs()),
        input.content,
      );
    },
    (ctx, { content: _content, ...input }, stored) =>
      writeStoredFile(ctx.db, {
        ...input,
        ...stored,
        folder: { holds: input.folderHolds },
        author: input.authorAmong === undefined ? seatOf(ctx).id : null,
        meetingId: ctx.meeting?.id ?? null,
      }),
  ),

  delete_file: tool(RUNNER_TOOL_INPUTS.delete_file.input, (ctx, input) => {
    const seat = seatOf(ctx);
    requireFileWriter(seat, input.path);
    return deleteFile(ctx.db, {
      ...input,
      folder: { holds: input.folderHolds },
      author: input.authorAmong === undefined ? seat.id : null,
      meetingId: ctx.meeting?.id ?? null,
    });
  }),

  set_reminder: tool(RUNNER_TOOL_INPUTS.set_reminder.input, (ctx, input) =>
    setReminder(ctx.db, {
      seat: input.seat ?? seatOf(ctx).id,
      dueOn: input.dueOn,
      body: input.body,
      createdBy: seatOf(ctx).id,
      meetingId: ctx.meeting?.id ?? null,
    }),
  ),

  cancel_reminder: tool(
    RUNNER_TOOL_INPUTS.cancel_reminder.input,
    (ctx, input) =>
      cancelReminder(ctx.db, {
        ...input,
        by:
          ctx.meeting === null
            ? undefined
            : {
                seatId: seatOf(ctx).id,
                meetingId: ctx.meeting.id,
                language: ctx.language,
              },
      }),
  ),

  get_status: tool(
    RUNNER_TOOL_INPUTS.get_status.input,
    (ctx) =>
      getStatus(ctx.db, {
        seat: seatOf(ctx),
        meetingId: ctx.meeting?.id ?? null,
        now: ctx.now,
      }),
    { reads: true },
  ),

  get_reminders: tool(
    RUNNER_TOOL_INPUTS.get_reminders.input,
    async (ctx, input) => ({
      reminders: await teamReminders(ctx.db, {
        today: ctx.today,
        due: input.due,
      }),
    }),
    { reads: true },
  ),

  get_orders: tool(
    RUNNER_TOOL_INPUTS.get_orders.input,
    async (ctx, input) => ({
      orders: await getOrders(ctx.db, input, { now: ctx.now }),
    }),
    { reads: true },
  ),

  get_investor_notes: tool(
    RUNNER_TOOL_INPUTS.get_investor_notes.input,
    async (ctx) => {
      requireRole(seatOf(ctx), "pm", "read the investor's notes");
      return { notes: await getInvestorNotes(ctx.db) };
    },
    { reads: true },
  ),

  get_trade_log: tool(
    RUNNER_TOOL_INPUTS.get_trade_log.input,
    async (ctx, input) => ({
      entries: await getTradeLog(ctx.db, input, {
        now: ctx.now,
        language: ctx.language,
      }),
    }),
    { reads: true },
  ),

  get_bars: tool(
    RUNNER_TOOL_INPUTS.get_bars.input,
    async (ctx, input) => {
      const before = input.before ?? readsBefore(ctx);
      const from =
        input.from ??
        (input.tradingDays === undefined
          ? defaultReadStart(before)
          : tradingDaysStart(before, input.tradingDays));
      const { read, unstored } = await pricesFromSource(ctx.db, {
        provider: ctx.provider(),
        now: ctx.now,
        wants: input.symbols.map((symbol) => ({ symbol, before, from })),
      });
      const bars = await sourceBars(
        ctx.db,
        input.symbols,
        input.tradingDays === undefined
          ? { before, from }
          : { before, from: input.from, tradingDays: input.tradingDays },
        unstored,
      );
      const splits = await getSplits(
        ctx.db,
        input.symbols,
        { before },
        unstored,
      );
      return {
        before,
        ...read,
        bars: byKey(bars),
        splits: Object.fromEntries(
          input.symbols.map((symbol) => [
            symbol,
            splits.filter((split) => split.symbol === symbol),
          ]),
        ),
        dividends: await getDividends(
          ctx.db,
          input.symbols,
          { from, before },
          unstored,
        ),
      };
    },
    { reads: true },
  ),

  get_dividends: tool(
    RUNNER_TOOL_INPUTS.get_dividends.input,
    async (ctx, input) => {
      const before = input.before ?? readsBefore(ctx);
      const from = input.from ?? defaultReadStart(before);
      const { read, unstored } = await fetchForRead(ctx, input.symbols, {
        before,
        from,
      });
      return {
        ...read,
        dividends: await getDividends(
          ctx.db,
          input.symbols,
          { from, before },
          unstored,
        ),
      };
    },
    { reads: true },
  ),

  propose_order: fetchingTool(
    RUNNER_TOOL_INPUTS.propose_order.input,
    (ctx, input) =>
      fetchOrderPrice(ctx.db, {
        pm: seatOf(ctx),
        meetingId: meetingOf(ctx).id,
        provider: ctx.provider(),
        now: ctx.now,
        ...input,
      }),
    async (ctx, input, instrument) =>
      withEstimatedCommission(
        await proposeFetchedOrder(
          ctx.db,
          {
            pm: seatOf(ctx),
            meetingId: meetingOf(ctx).id,
            now: ctx.now,
            ...input,
          },
          instrument,
        ),
      ),
    { meeting: "required" },
  ),

  sign_off: tool(
    RUNNER_TOOL_INPUTS.sign_off.input,
    (ctx, input) =>
      signOff(ctx.db, {
        risk: seatOf(ctx),
        meetingId: meetingOf(ctx).id,
        language: ctx.language,
        now: ctx.now,
        ...input,
      }),
    { meeting: "required" },
  ),

  hire_analyst: tool(
    RUNNER_TOOL_INPUTS.hire_analyst.input,
    (ctx, input) =>
      hireAnalyst(ctx.db, {
        pm: seatOf(ctx),
        meetingId: meetingOf(ctx).id,
        now: ctx.now,
        ...input,
      }),
    { meeting: "required" },
  ),

  dismiss_analyst: tool(
    RUNNER_TOOL_INPUTS.dismiss_analyst.input,
    (ctx, input) =>
      dismissAnalyst(ctx.db, {
        pm: seatOf(ctx),
        meetingId: meetingOf(ctx).id,
        now: ctx.now,
        ...input,
      }),
    { meeting: "required" },
  ),

  cancel_order: tool(
    RUNNER_TOOL_INPUTS.cancel_order.input,
    (ctx, input) =>
      cancelOrder(ctx.db, {
        pm: seatOf(ctx),
        meetingId: meetingOf(ctx).id,
        language: ctx.language,
        now: ctx.now,
        ...input,
      }),
    { meeting: "required" },
  ),
};
