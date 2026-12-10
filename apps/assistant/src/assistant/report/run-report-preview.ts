import { and, eq, gte, isNull } from "drizzle-orm";
import type { CalendarPolicy } from "#src/assistant/agent/calendar/run-calendars.ts";
import {
  agentActions,
  agentRuns,
  morningReportPreviews,
} from "#src/assistant/db/schema.ts";
import type { UserScope } from "#src/assistant/db/types.ts";
import {
  openReportMailAccounts,
  readReportAccounts,
  reportContent,
  reportMailStart,
  runReportOverMailAccounts,
  type ReportBuildDeps,
} from "./build-morning-report.ts";
import type { ClaimedReportPreview } from "./claim-report-preview.ts";
import { localClock } from "./due-report-date.ts";
import { MORNING_REPORT_BUDGET_MS } from "./make-morning-report-cron.ts";
import { previewImapSession } from "./preview-imap-session.ts";

/** A preview changes no calendar: every write tool denies with this. */
const readOnlyCalendars: CalendarPolicy = () => ({
  canWrite: false,
  denial:
    "This is a preview, so the calendar was not changed. Say in the report what you would change.",
});

/**
 * The Message-IDs, per account, of the mail that real reports marked read since
 * `since`. A preview shows this mail as unread, as the real report saw it. A
 * mail is marked read only after it arrives, so a mark from before `since`
 * cannot be on mail that the preview covers.
 */
async function readMailMarkedReadByReports(
  { db, userId }: UserScope,
  since: Date,
): Promise<Map<string, Set<string>>> {
  const rows = await db
    .select({
      accountId: agentActions.accountId,
      messageId: agentActions.messageId,
    })
    .from(agentActions)
    .innerJoin(agentRuns, eq(agentActions.runId, agentRuns.id))
    .where(
      and(
        eq(agentActions.userId, userId),
        eq(agentRuns.userId, userId),
        eq(agentRuns.task, "report"),
        eq(agentActions.kind, "mark_read"),
        gte(agentActions.createdAt, since),
        isNull(agentActions.undoneAt),
      ),
    );
  const marked = new Map<string, Set<string>>();
  for (const { accountId, messageId } of rows) {
    if (!accountId || !messageId) continue;
    const ids = marked.get(accountId) ?? new Set();
    marked.set(accountId, ids.add(messageId));
  }
  return marked;
}

async function buildPreview(
  scope: UserScope,
  {
    startedAt,
    localDate,
    mailWindow,
    settings,
    recentReports,
  }: ClaimedReportPreview,
  deps: ReportBuildDeps | null,
) {
  if (!deps) return { error: "no-mail-account" as const };
  const { models } = deps;
  if (!models) return { error: "no-model" as const };
  const accounts = await readReportAccounts(scope);
  if (accounts.length === 0) return { error: "no-mail-account" as const };
  const mailStart = reportMailStart({
    recentReports,
    timeZone: settings.timeZone,
    mailWindow,
  });
  const markedRead = await readMailMarkedReadByReports(
    scope,
    new Date(
      Math.min(...accounts.map((account) => mailStart(account.id).getTime())),
    ),
  );
  const mailAccounts = await openReportMailAccounts(
    scope,
    deps,
    (session, accountId) =>
      previewImapSession(session, markedRead.get(accountId) ?? new Set()),
  );
  try {
    if (mailAccounts.accounts.length === 0) {
      return { error: "no-mail-account" as const };
    }
    const agent = await runReportOverMailAccounts(
      { ...scope, endsAt: startedAt.getTime() + MORNING_REPORT_BUDGET_MS },
      { ...deps, models },
      {
        mailAccounts,
        settings,
        today: localDate,
        mailWindow,
        mailStart,
        calendarPolicy: readOnlyCalendars,
        task: "report-preview",
      },
    );
    if (!agent.report) return { error: "no-report" as const };
    return {
      content: reportContent({
        mailDate: localClock(mailWindow.start, settings.timeZone).date,
        status: "written",
        agent,
        accounts,
        mailAccounts,
      }),
      todoChanges: agent.todoChanges,
      localDate,
      builtAt: deps.now(),
    };
  } finally {
    await mailAccounts.finish();
  }
}

/**
 * Runs the real report agent for a claimed preview and stores what it
 * submits in the preview row. A failure keeps the last built preview in the
 * row. It stores no report, applies no to-do changes, never calls
 * `markWindowMailRead` and sends no push. The agent has the calendar write
 * tools, but the calendars are read-only. Every failure ends as a `failed`
 * row, so this does not throw unless the database fails.
 */
export async function runReportPreview(
  scope: UserScope,
  claim: ClaimedReportPreview,
  deps: ReportBuildDeps | null,
): Promise<void> {
  const finished = await buildPreview(scope, claim, deps).catch(
    (error: unknown) => {
      console.error(
        "Report preview failed",
        error instanceof Error ? error.message : error,
      );
      return { error: "error" as const };
    },
  );
  await scope.db
    .update(morningReportPreviews)
    .set({
      ...finished,
      status: "error" in finished ? "failed" : "done",
    })
    .where(
      and(
        eq(morningReportPreviews.userId, scope.userId),
        eq(morningReportPreviews.status, "running"),
        eq(morningReportPreviews.startedAt, claim.startedAt),
      ),
    );
}
