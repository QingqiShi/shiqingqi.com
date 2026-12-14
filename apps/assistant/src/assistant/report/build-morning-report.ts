import { and, desc, eq } from "drizzle-orm";
import { listUndoneForAgent } from "#src/assistant/activity/list-undone-for-agent.ts";
import {
  RunCalendars,
  type CalendarPolicy,
} from "#src/assistant/agent/calendar/run-calendars.ts";
import {
  RunMailAccounts,
  type SessionDecorator,
} from "#src/assistant/agent/mail/run-mail-accounts.ts";
import { applyTodoChanges } from "#src/assistant/agent/todos/apply-todo-changes.ts";
import {
  readDeletedTodos,
  readOpenTodos,
  readRejectedTodos,
} from "#src/assistant/agent/todos/read-open-todos.ts";
import type { AgentModels } from "#src/assistant/ai/get-agent-models.ts";
import type { CalendarConnector } from "#src/assistant/calendar/caldav/types.ts";
import {
  mailAccounts,
  morningReports,
  type UserLocale,
} from "#src/assistant/db/schema.ts";
import type { UserScope } from "#src/assistant/db/types.ts";
import type { MailAccountDeps } from "#src/assistant/mail/accounts/open-imap-session.ts";
import { dueReportDate, LAST_TRY_HOUR, localClock } from "./due-report-date.ts";
import {
  localDayBounds,
  reportMailWindow,
  type TimeBounds,
} from "./local-day-bounds.ts";
import {
  readReportSettings,
  type ReportSettings,
} from "./read-report-settings.ts";
import { runReportAgent, type ReportAgentResult } from "./run-report-agent.ts";
import type { MorningReportContent, MorningReportContentV2 } from "./types.ts";

type ReportWindowInput = Pick<
  Parameters<typeof runReportAgent>[1],
  "today" | "mailWindow" | "mailStart" | "task"
>;

/** A mail account that fails to open gets this many more tries in the run, this long apart. */
const LOGIN_RETRIES = 2;
const LOGIN_RETRY_WAIT_MS = 60_000;

/** A report looks back over at most this many stored reports for the mail a mail account missed. */
const MAX_REPORTS_BACK = 7;

export interface ReportBuildDeps {
  /** Null when no API key is set: then the runs try again until the last try of the day. */
  models: AgentModels | null;
  mail: MailAccountDeps;
  calendarConnector: CalendarConnector;
  now: () => Date;
  sleep: (ms: number) => Promise<void>;
}

export interface BuiltReport {
  id: string;
  localDate: string;
  locale: UserLocale;
  status: MorningReportContentV2["status"];
  headline: string | null;
  newTodos: number;
  /** The mails marked read once the report was stored. */
  markedRead: number;
  calendarChanges: number;
}

export interface RecentReport {
  localDate: string;
  content: MorningReportContent;
}

/** The mail accounts a report should read. */
export function readReportAccounts({ db, userId }: UserScope) {
  return db
    .select({ id: mailAccounts.id, address: mailAccounts.address })
    .from(mailAccounts)
    .where(eq(mailAccounts.userId, userId));
}

/** The user's newest reports, newest first: enough to find the mail a mail account missed. */
export function readRecentReports({
  db,
  userId,
}: UserScope): Promise<RecentReport[]> {
  return db
    .select({
      localDate: morningReports.localDate,
      content: morningReports.content,
    })
    .from(morningReports)
    .where(eq(morningReports.userId, userId))
    .orderBy(desc(morningReports.localDate))
    .limit(MAX_REPORTS_BACK);
}

/** The report that is due now, or null when none is. */
async function readPlan(scope: UserScope, builtAt: Date) {
  const accounts = await readReportAccounts(scope);
  if (accounts.length === 0) return null;
  const settings = await readReportSettings(scope);
  const recentReports = await readRecentReports(scope);
  const localDate = dueReportDate({
    now: builtAt,
    timeZone: settings.timeZone,
    reportHour: settings.reportHour,
    latestReportDate: recentReports.at(0)?.localDate ?? null,
  });
  if (!localDate) return null;
  return { accounts, settings, localDate, recentReports };
}

/**
 * The `mailDate` of the oldest report in the unbroken run of newest reports
 * that could not read the account; null when the newest report read it.
 */
function firstMailDay(
  accountId: string,
  recentReports: readonly { content: MorningReportContent }[],
) {
  let since: string | null = null;
  for (const { content } of recentReports) {
    const missed = content.unreadMailAccounts.some(
      (box) => box.accountId === accountId,
    );
    if (!missed) break;
    since = content.mailDate;
  }
  return since;
}

/** Where a report's mail starts for each account: the window's start, or earlier when earlier reports missed the account. */
export function reportMailStart({
  recentReports,
  timeZone,
  mailWindow,
}: {
  recentReports: readonly { content: MorningReportContent }[];
  timeZone: string;
  mailWindow: TimeBounds;
}) {
  return (accountId: string) => {
    const missedDay = firstMailDay(accountId, recentReports);
    // An older report covers its whole local day, and its stored content
    // does not say whether it does. So start at local midnight: a few hours
    // of mail can show again, but no mail is lost.
    return missedDay
      ? localDayBounds(missedDay, timeZone).start
      : mailWindow.start;
  };
}

/** Opens the user's mail accounts for a report run: one that fails to open gets more tries. */
export function openReportMailAccounts(
  { db, userId }: UserScope,
  deps: Pick<ReportBuildDeps, "mail" | "sleep">,
  decorateSession?: SessionDecorator,
) {
  return RunMailAccounts.open(db, userId, deps.mail, {
    decorateSession,
    loginRetries: {
      times: LOGIN_RETRIES,
      wait: () => deps.sleep(LOGIN_RETRY_WAIT_MS),
    },
  });
}

/**
 * Runs the report agent over open mail accounts, with the calendars, the open
 * to-dos and the catch-up for mail accounts that earlier reports missed.
 */
export async function runReportOverMailAccounts(
  scope: UserScope & { endsAt: number },
  deps: Pick<ReportBuildDeps, "mail" | "calendarConnector" | "now"> & {
    models: AgentModels;
  },
  {
    mailAccounts,
    settings,
    calendarPolicy,
    ...reportWindow
  }: ReportWindowInput & {
    mailAccounts: RunMailAccounts;
    settings: ReportSettings;
    /** Which calendars the agent may change; by default, all of them. */
    calendarPolicy?: CalendarPolicy;
  },
): Promise<ReportAgentResult> {
  const { db, userId } = scope;
  return runReportAgent(
    { ...scope, now: deps.now },
    {
      ...reportWindow,
      models: deps.models,
      mailAccounts,
      calendars: await RunCalendars.open(
        db,
        userId,
        { calendarConnector: deps.calendarConnector, auth: deps.mail.auth },
        calendarPolicy,
      ),
      openTodos: await readOpenTodos(scope),
      deletedTodos: await readDeletedTodos(scope, deps.now()),
      rejectedTodos: await readRejectedTodos(scope, deps.now()),
      undoneTodoChanges: await listUndoneForAgent(scope, deps.now(), "todos"),
      locale: settings.locale,
      timeZone: settings.timeZone,
    },
  );
}

/** What a run stores or shows as the report, from what the agent did. */
export function reportContent({
  mailDate,
  status,
  agent,
  accounts,
  mailAccounts,
}: {
  mailDate: string;
  status: MorningReportContentV2["status"];
  agent: ReportAgentResult | null;
  /** Every account the report should read. */
  accounts: readonly { id: string; address: string }[];
  mailAccounts: RunMailAccounts;
}): MorningReportContentV2 {
  const report = agent?.report ?? null;
  const opened = new Set(mailAccounts.accounts.map((account) => account.id));
  return {
    version: 2,
    mailDate,
    status,
    headline: report?.headline ?? null,
    needsAction: report?.needsAction ?? [],
    worthKnowing: report?.worthKnowing ?? [],
    rest: report?.rest ?? null,
    agenda: agent?.agenda ?? null,
    ...(agent?.calendarUnread ? { calendarUnread: true } : {}),
    mailCount: agent?.mailCount ?? 0,
    ranOutOfTime: agent?.run.forcedFinish ?? false,
    unreadMailAccounts: accounts
      .filter((account) => !opened.has(account.id))
      .map((account) => ({
        accountId: account.id,
        address: account.address,
      })),
    doneTodos:
      (report ? agent?.todoChanges.done : undefined)?.map(
        ({ id, title, reason }) => ({ id, title, reason }),
      ) ?? [],
    waitingTodoIds: (report ? agent?.todoChanges.waiting : undefined)?.map(
      ({ id }) => id,
    ),
    repliedTodoIds: (report ? agent?.todoChanges.replied : undefined)?.map(
      ({ id }) => id,
    ),
  };
}

/**
 * Builds the user's morning report when one is due (see `dueReportDate`).
 * The report agent reads the mail of the report's window and submits the
 * report. Code reads the day's calendar. The report and the agent's to-do
 * changes are stored in one transaction, and only after that is the mail of
 * the window marked read. The agent's calendar changes happen during its run
 * and stay, whatever the run stores. A mail account that cannot be read does
 * not delay the report: the report says so, and the next report that can read
 * the account also covers the mail it missed. The mail itself is never stored.
 *
 * Returns null when no report is due, the user has no mail account, or another
 * run stored the day first. Until the last try of the day, it returns "retry"
 * and stores nothing when no mail account can be read or the agent submits no
 * report.
 */
export async function buildMorningReport(
  scope: UserScope & {
    /** The agent must submit by this time; the writes come after it. */
    endsAt: number;
  },
  deps: ReportBuildDeps,
): Promise<BuiltReport | "retry" | null> {
  const { db, userId } = scope;
  const builtAt = deps.now();
  const plan = await readPlan(scope, builtAt);
  if (!plan) return null;

  const { settings, localDate, recentReports } = plan;
  const lastTry = localClock(builtAt, settings.timeZone).hour >= LAST_TRY_HOUR;
  if (!deps.models && !lastTry) return "retry";
  const mailWindow = reportMailWindow(
    localDate,
    settings.reportHour,
    settings.timeZone,
    recentReports.at(0)?.localDate ?? null,
  );
  const mailAccounts = await openReportMailAccounts(scope, deps);
  try {
    let agent: ReportAgentResult | null = null;
    if (deps.models && mailAccounts.accounts.length > 0) {
      agent = await runReportOverMailAccounts(
        scope,
        { ...deps, models: deps.models },
        {
          mailAccounts,
          settings,
          today: localDate,
          mailWindow,
          mailStart: reportMailStart({
            recentReports,
            timeZone: settings.timeZone,
            mailWindow,
          }),
          task: "report",
        },
      );
    }
    const report = agent?.report ?? null;
    const status: MorningReportContentV2["status"] = report
      ? "written"
      : deps.models
        ? "failed"
        : "no-model";
    if (status !== "written" && !lastTry) return "retry";

    const changes = report ? agent?.todoChanges : undefined;
    const content = reportContent({
      mailDate: localClock(mailWindow.start, settings.timeZone).date,
      status,
      agent,
      accounts: plan.accounts,
      mailAccounts,
    });

    const stored = await db.transaction(async (tx) => {
      const row = (
        await tx
          .insert(morningReports)
          .values({
            userId,
            localDate,
            content,
            modelId: report ? (deps.models?.agent.id ?? null) : null,
            builtAt,
          })
          .onConflictDoNothing({
            target: [morningReports.userId, morningReports.localDate],
          })
          .returning({ id: morningReports.id })
      ).at(0);
      if (!row) return null;
      if (agent && changes) {
        const { keptOpen } = await applyTodoChanges(tx, {
          userId,
          reportId: row.id,
          runId: agent.run.runId,
          now: builtAt,
          changes,
          calendar: {
            calendarConnector: deps.calendarConnector,
            auth: deps.mail.auth,
          },
        });
        if (keptOpen.length > 0) {
          const failureOf = new Map(
            keptOpen.map(({ id, failure }) => [id, failure]),
          );
          await tx
            .update(morningReports)
            .set({
              content: {
                ...content,
                doneTodos: content.doneTodos.filter(
                  ({ id }) => !failureOf.has(id),
                ),
                keptOpenTodos: content.doneTodos.flatMap(({ id, title }) => {
                  const failure = failureOf.get(id);
                  return failure ? [{ id, title, failure }] : [];
                }),
              },
            })
            .where(
              and(
                eq(morningReports.id, row.id),
                eq(morningReports.userId, userId),
              ),
            );
        }
      }
      return row;
    });
    if (!stored) return null;
    const markedRead =
      report && agent
        ? await agent.markWindowMailRead(
            `In the morning report of ${localDate}`,
          )
        : 0;
    return {
      id: stored.id,
      localDate,
      locale: settings.locale,
      status,
      headline: content.headline,
      newTodos: changes?.added.length ?? 0,
      markedRead,
      calendarChanges: agent?.calendarChanges ?? 0,
    };
  } finally {
    await mailAccounts.finish();
  }
}
