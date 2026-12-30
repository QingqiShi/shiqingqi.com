import { requirePm } from "../agents/require-pm.ts";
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
import { addToMessageLog } from "../message-log/add-to-message-log.ts";
import { readMessageLog } from "../message-log/read-message-log.ts";
import { sessionWork } from "../message-log/session-work.ts";
import { cancelReminder } from "../reminders/cancel-reminder.ts";
import { setReminder } from "../reminders/set-reminder.ts";
import { teamReminders } from "../reminders/team-reminders.ts";
import { writeEventsSegment } from "../runner-events/write-events-segment.ts";
import { ServerError } from "../server-error.ts";
import { recordTeamExpenses } from "../team-expenses/record-team-expenses.ts";
import { closeTeamSession } from "../team-sessions/close-team-session.ts";
import { interruptTeamSession } from "../team-sessions/interrupt-team-session.ts";
import { listTeamSessions } from "../team-sessions/list-team-sessions.ts";
import { loadSessionChecks } from "../team-sessions/load-session-checks.ts";
import { loadSessionOpening } from "../team-sessions/load-session-opening.ts";
import { openTeamSession } from "../team-sessions/open-team-session.ts";
import { reportStartFailure } from "../team-sessions/report-start-failure.ts";
import { writeSummary } from "../team-sessions/write-summary.ts";
import {
  cancelPlannedStart,
  plannedSession,
  planStart,
} from "../team-start/plan-start.ts";
import { cancelOrder } from "../trading/cancel-order.ts";
import {
  getOrders,
  withEstimatedCommission,
  withoutHiddenFields,
} from "../trading/get-orders.ts";
import { getTradeLog } from "../trading/get-trade-log.ts";
import { fetchOrderPrice, placeFetchedOrder } from "../trading/place-order.ts";
import { writeTranscriptSegment } from "../transcripts/write-transcript-segment.ts";
import { DECISION_TOOLS } from "./decision-tools.ts";
import {
  RUNNER_TOOL_INPUTS,
  type RunnerToolName,
} from "./runner-tool-inputs.ts";
import {
  fetchingTool,
  teamSessionOf,
  agentOf,
  tool,
  type RunnerTool,
  type ToolContext,
} from "./tool.ts";
import {
  lineWithoutFormerTeamText,
  requireSinceFormerTeam,
  teamSessionsSinceFormerTeam,
  withoutFormerTeamText,
} from "./without-former-team-text.ts";

/** The default `before` date of a read: tomorrow, so that the read runs up to the latest close. */
function readsBefore(ctx: ToolContext): string {
  return addDays(ctx.today, 1);
}

/** Fetches the prices that a read needs and that are not stored. */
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
  open_team_session: tool(
    RUNNER_TOOL_INPUTS.open_team_session.input,
    async (ctx, input) => {
      if (!input.roster.some((agent) => agent.id === ctx.agentId)) {
        throw new ServerError(
          403,
          "unknown_agent",
          `The agent that opens the team session, ${ctx.agentId}, is not in the roster it sends.`,
        );
      }
      return openTeamSession(ctx.db, {
        roster: input.roster.map((agent) => ({
          id: agent.id,
          role: agent.role,
          name: agent.name ?? agent.id,
        })),
        dailyStartAt:
          input.dailyStartAt === undefined
            ? undefined
            : new Date(input.dailyStartAt),
        now: ctx.now,
      });
    },
    { knownAgent: false },
  ),

  interrupt_team_session: tool(
    RUNNER_TOOL_INPUTS.interrupt_team_session.input,
    (ctx, input) =>
      interruptTeamSession(ctx.db, teamSessionOf(ctx).id, input.note, {
        unsolved: input.unsolved,
        now: ctx.now,
      }),
    { teamSession: "required" },
  ),

  close_team_session: tool(
    RUNNER_TOOL_INPUTS.close_team_session.input,
    (ctx, input) =>
      closeTeamSession(ctx.db, teamSessionOf(ctx).id, {
        minutes: input.minutes,
        usage: input.usage ?? null,
        unsolved: input.unsolved,
        now: ctx.now,
      }),
    { teamSession: "required" },
  ),

  list_team_sessions: tool(
    RUNNER_TOOL_INPUTS.list_team_sessions.input,
    async (ctx) => ({
      teamSessions: teamSessionsSinceFormerTeam(await listTeamSessions(ctx.db)),
    }),
    { reads: true },
  ),

  session_work: tool(
    RUNNER_TOOL_INPUTS.session_work.input,
    async (ctx, input) => {
      await requireSinceFormerTeam(ctx.db, input.teamSessionId);
      const work = await sessionWork(ctx.db, {
        teamSessionId: input.teamSessionId,
        agentId: agentOf(ctx).id,
        now: ctx.now,
      });
      return work;
    },
    { reads: true },
  ),

  session_opening: tool(
    RUNNER_TOOL_INPUTS.session_opening.input,
    (ctx) =>
      loadSessionOpening(ctx.db, {
        teamSessionId: teamSessionOf(ctx).id,
        provider: ctx.provider(),
        now: ctx.now,
        today: ctx.today,
      }),
    { teamSession: "required", reads: true },
  ),

  session_checks: tool(
    RUNNER_TOOL_INPUTS.session_checks.input,
    (ctx) =>
      loadSessionChecks(ctx.db, {
        today: ctx.today,
        teamSession: teamSessionOf(ctx),
      }),
    { teamSession: "required", reads: true },
  ),

  write_summary: tool(
    RUNNER_TOOL_INPUTS.write_summary.input,
    (ctx, { text }) =>
      writeSummary(ctx.db, {
        writer: agentOf(ctx),
        teamSessionId: teamSessionOf(ctx).id,
        text,
      }),
    { teamSession: "required" },
  ),

  report_start_failure: tool(
    RUNNER_TOOL_INPUTS.report_start_failure.input,
    (ctx, input) =>
      reportStartFailure(ctx.db, { reason: input.reason, now: ctx.now }),
    { knownAgent: false },
  ),

  record_expenses: tool(
    RUNNER_TOOL_INPUTS.record_expenses.input,
    (ctx, input) => recordTeamExpenses(ctx.db, input.expenses),
    // The runner books expenses at its start, before open_team_session has sent the roster to a new database.
    { knownAgent: false },
  ),

  write_events_segment: tool(
    RUNNER_TOOL_INPUTS.write_events_segment.input,
    (ctx, { processStartedAt, v: _v, ...segment }) =>
      writeEventsSegment(ctx.blobs(), {
        teamSessionId: teamSessionOf(ctx).id,
        processStartedAt,
        segment,
      }),
    // As write_transcript_segment: no row, and a conditional write that is safe to resend.
    { teamSession: "required", knownAgent: false, reads: true },
  ),

  write_transcript_segment: tool(
    RUNNER_TOOL_INPUTS.write_transcript_segment.input,
    (ctx, { agentSessionId, subagent, v: _v, ...segment }) =>
      writeTranscriptSegment(ctx.blobs(), {
        teamSessionId: teamSessionOf(ctx).id,
        agent: subagent ?? agentOf(ctx).id,
        agentSessionId,
        segment,
      }),
    // It writes no database row. A resend is safe because each write is conditional on the segment's etag, and a blob must not be written inside the claim's transaction: a rollback would not undo it.
    { teamSession: "required", reads: true, allowsNul: true },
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

  add_to_message_log: tool(
    RUNNER_TOOL_INPUTS.add_to_message_log.input,
    (ctx, input) =>
      addToMessageLog(ctx.db, {
        teamSessionId: teamSessionOf(ctx).id,
        agent: agentOf(ctx),
        kind: input.kind,
        toAgents: input.toAgents,
        toEveryone: input.toEveryone,
        body: input.body,
      }),
    { teamSession: "required" },
  ),

  read_message_log: tool(
    RUNNER_TOOL_INPUTS.read_message_log.input,
    async (ctx, input) => {
      const teamSessionId = input.teamSessionId ?? teamSessionOf(ctx).id;
      await requireSinceFormerTeam(ctx.db, teamSessionId);
      return readMessageLog(ctx.db, { teamSessionId, after: input.after });
    },
    { reads: true },
  ),

  read_all_files: tool(
    RUNNER_TOOL_INPUTS.read_all_files.input,
    async (ctx, input) => ({
      files: await readAllFiles(
        ctx.db,
        requireFileBlobs(ctx.blobs()),
        ctx.teamSession?.id ?? null,
        input.held,
        input.owners,
      ),
    }),
    { reads: true },
  ),

  write_file: fetchingTool(
    RUNNER_TOOL_INPUTS.write_file.input,
    (ctx, input) => {
      requireFileWriter(agentOf(ctx), checkFilePath(input.path));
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
        author: input.authorAmong === undefined ? agentOf(ctx).id : null,
        teamSessionId: ctx.teamSession?.id ?? null,
      }),
  ),

  delete_file: tool(RUNNER_TOOL_INPUTS.delete_file.input, (ctx, input) => {
    const agent = agentOf(ctx);
    requireFileWriter(agent, input.path);
    return deleteFile(ctx.db, {
      ...input,
      folder: { holds: input.folderHolds },
      author: input.authorAmong === undefined ? agent.id : null,
      teamSessionId: ctx.teamSession?.id ?? null,
    });
  }),

  set_reminder: tool(RUNNER_TOOL_INPUTS.set_reminder.input, (ctx, input) =>
    setReminder(ctx.db, {
      agent: agentOf(ctx).id,
      dueOn: input.dueOn,
      body: input.body,
      createdBy: agentOf(ctx).id,
      teamSessionId: ctx.teamSession?.id ?? null,
    }),
  ),

  cancel_reminder: tool(
    RUNNER_TOOL_INPUTS.cancel_reminder.input,
    (ctx, input) =>
      cancelReminder(ctx.db, {
        ...input,
        by:
          ctx.teamSession === null
            ? undefined
            : {
                agentId: agentOf(ctx).id,
                teamSessionId: ctx.teamSession.id,
              },
      }),
  ),

  plan_session: tool(
    RUNNER_TOOL_INPUTS.plan_session.input,
    async (ctx, input) => {
      requirePm(agentOf(ctx), "plan a session");
      return plannedSession(
        await planStart(ctx.db, {
          startAt: new Date(input.startAt),
          reason: input.reason,
          teamSessionId: teamSessionOf(ctx).id,
          copy: ctx.waitingStarts(),
          now: ctx.now,
        }),
      );
    },
    { teamSession: "required" },
  ),

  cancel_planned_session: tool(
    RUNNER_TOOL_INPUTS.cancel_planned_session.input,
    async (ctx, { id }) => {
      requirePm(agentOf(ctx), "cancel a planned session");
      const cancelled = await cancelPlannedStart(ctx.db, {
        id,
        by: "pm",
        now: ctx.now,
      });
      if (cancelled === null) {
        throw new ServerError(
          404,
          "no_such_planned_session",
          "No planned session with this id waits to start. get_status lists those that do.",
        );
      }
      return { cancelled: plannedSession(cancelled) };
    },
  ),

  get_status: tool(
    RUNNER_TOOL_INPUTS.get_status.input,
    async (ctx) => {
      const status = await getStatus(ctx.db, {
        agent: agentOf(ctx),
        teamSessionId: ctx.teamSession?.id ?? null,
        now: ctx.now,
      });
      return status;
    },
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
    async (ctx, input) => {
      const orders = await getOrders(ctx.db, input, { now: ctx.now });
      return { orders: orders.map(withoutFormerTeamText) };
    },
    { reads: true },
  ),

  get_investor_notes: tool(
    RUNNER_TOOL_INPUTS.get_investor_notes.input,
    async (ctx) => {
      requirePm(agentOf(ctx), "read the investor's notes");
      return {
        notes: await getInvestorNotes(ctx.db, ctx.teamSession?.id ?? null),
      };
    },
    { reads: true },
  ),

  get_trade_log: tool(
    RUNNER_TOOL_INPUTS.get_trade_log.input,
    async (ctx, input) => {
      const entries = await getTradeLog(ctx.db, input, {
        now: ctx.now,
      });
      return { entries: entries.map(lineWithoutFormerTeamText) };
    },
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

  place_order: fetchingTool(
    RUNNER_TOOL_INPUTS.place_order.input,
    (ctx, input) =>
      fetchOrderPrice(ctx.db, {
        pm: agentOf(ctx),
        teamSessionId: teamSessionOf(ctx).id,
        provider: ctx.provider(),
        now: ctx.now,
        ...input,
      }),
    async (ctx, input, instrument) =>
      withoutFormerTeamText(
        withoutHiddenFields(
          withEstimatedCommission(
            await placeFetchedOrder(
              ctx.db,
              {
                pm: agentOf(ctx),
                teamSessionId: teamSessionOf(ctx).id,
                now: ctx.now,
                ...input,
              },
              instrument,
            ),
          ),
        ),
      ),
    { teamSession: "required" },
  ),

  cancel_order: tool(
    RUNNER_TOOL_INPUTS.cancel_order.input,
    async (ctx, input) => {
      const order = await cancelOrder(ctx.db, {
        pm: agentOf(ctx),
        teamSessionId: teamSessionOf(ctx).id,
        now: ctx.now,
        ...input,
      });
      return withoutFormerTeamText(withoutHiddenFields(order));
    },
    { teamSession: "required" },
  ),

  ...DECISION_TOOLS,
};
