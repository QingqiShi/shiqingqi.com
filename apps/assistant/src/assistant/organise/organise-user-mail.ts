import { eq } from "drizzle-orm";
import { listUndoneForAgent } from "#src/assistant/activity/list-undone-for-agent.ts";
import { createCalendarTools } from "#src/assistant/agent/calendar/create-calendar-tools.ts";
import { EventHandles } from "#src/assistant/agent/calendar/event-handles.ts";
import { RunCalendars } from "#src/assistant/agent/calendar/run-calendars.ts";
import { sourceMailOf } from "#src/assistant/agent/calendar/source-mail-of.ts";
import type { CalendarToolStats } from "#src/assistant/agent/calendar/types.ts";
import { createMailTools } from "#src/assistant/agent/mail/create-mail-tools.ts";
import { isInbox } from "#src/assistant/agent/mail/destination-denial.ts";
import { MailHandles } from "#src/assistant/agent/mail/mail-handles.ts";
import { RunMailAccounts } from "#src/assistant/agent/mail/run-mail-accounts.ts";
import type { MailToolStats } from "#src/assistant/agent/mail/types.ts";
import {
  runAgent,
  type AgentRunResult,
} from "#src/assistant/agent/run-agent.ts";
import type { AssistantModel } from "#src/assistant/ai/types.ts";
import type { CalendarConnector } from "#src/assistant/calendar/caldav/types.ts";
import { DEFAULT_TIME_ZONE, userSettings } from "#src/assistant/db/schema.ts";
import type { UserScope } from "#src/assistant/db/types.ts";
import type { MailAccountDeps } from "#src/assistant/mail/accounts/open-imap-session.ts";
import { organiseTask, type InboxState } from "./organise-task.ts";

/**
 * The mail tools of the organise agent: all but mark_read and mark_flagged,
 * because the user wants mail to stay unread until the morning report, and
 * the report decides what needs them.
 */
function organiseTools({
  mark_read: _markRead,
  mark_flagged: _markFlagged,
  ...tools
}: ReturnType<typeof createMailTools>["tools"]) {
  return tools;
}

/** Enough steps for a full inbox of a few hundred mails; the time budget usually ends a run first. */
const MAX_STEPS = 60;

export interface OrganiseDeps extends MailAccountDeps {
  calendarConnector: CalendarConnector;
  agent: AssistantModel;
  reader: AssistantModel;
}

interface OrganiseUserResult extends MailToolStats, CalendarToolStats {
  /** False when the user has not turned organising on: no mail account was opened. */
  enabled: boolean;
  accounts: number;
  failedAccounts: number;
  /** The mail in the inboxes when the run started. */
  inboxMail: number;
  /** Null when no inbox held mail, so no model ran. */
  run: Pick<AgentRunResult, "status" | "steps"> | null;
}

/**
 * Runs the organise agent over a user's mail accounts when the user has
 * turned organising on. It opens each account first and calls no model when
 * no inbox holds mail. With an iCloud account, the agent also gets the
 * calendar tools, which log in only when the agent first uses them.
 */
export async function organiseUserMail(
  scope: UserScope & { endsAt: number },
  deps: OrganiseDeps,
): Promise<OrganiseUserResult> {
  const { db, userId, endsAt } = scope;
  const result: OrganiseUserResult = {
    enabled: false,
    accounts: 0,
    failedAccounts: 0,
    inboxMail: 0,
    run: null,
    createdFolders: 0,
    renamedFolders: 0,
    deletedFolders: 0,
    moved: 0,
    markedRead: 0,
    markedUnread: 0,
    flagged: 0,
    unflagged: 0,
    createdEvents: 0,
    updatedEvents: 0,
    deletedEvents: 0,
  };
  const settings = (
    await db
      .select({
        enabled: userSettings.organiseEnabled,
        organiseInstructions: userSettings.organiseInstructions,
        locale: userSettings.locale,
        timeZone: userSettings.timeZone,
      })
      .from(userSettings)
      .where(eq(userSettings.userId, userId))
  ).at(0);
  if (!settings?.enabled) return result;
  result.enabled = true;

  const mailAccounts = await RunMailAccounts.open(db, userId, deps, {
    mustMove: true,
  });
  result.failedAccounts = mailAccounts.failedAccounts;
  try {
    const inboxes: InboxState[] = [];
    for (const account of mailAccounts.accounts) {
      const state = await mailAccounts
        .use(account.key, async (mailAccount) => {
          const inbox = mailAccount.folders.find(isInbox);
          if (!inbox) return null;
          await mailAccount.select(inbox.path, false);
          const all = await mailAccount.session.searchUids({});
          const unread = await mailAccount.session.searchUids({ seen: false });
          return {
            account: account.key,
            address: account.address,
            inbox: inbox.path,
            total: all.length,
            unread: unread.length,
          };
        })
        .catch(() => null);
      if (state) inboxes.push(state);
    }
    result.inboxMail = inboxes.reduce((sum, inbox) => sum + inbox.total, 0);
    if (result.inboxMail === 0) return result;

    const handles = new MailHandles();
    const calendars = await RunCalendars.open(db, userId, {
      calendarConnector: deps.calendarConnector,
      auth: deps.auth,
    });
    const timeZone = settings.timeZone || DEFAULT_TIME_ZONE;
    const made: { stats: (MailToolStats | CalendarToolStats)[] } = {
      stats: [],
    };
    const run = await runAgent(
      { db, userId, model: deps.agent, endsAt, now: deps.auth.now },
      {
        task: "organise",
        reasoning: "medium",
        instructions: organiseTask.instructions({
          ...settings,
          calendar: calendars.hasAccounts,
        }),
        prompt: organiseTask.prompt(
          inboxes.filter((inbox) => inbox.total > 0),
          deps.auth.now(),
          await listUndoneForAgent(scope, deps.auth.now(), "mail-and-calendar"),
        ),
        maxSteps: MAX_STEPS,
        tools: (context) => {
          const mail = createMailTools({
            mailAccounts,
            handles,
            reader: deps.reader,
            run: context,
            timeZone,
          });
          made.stats.push(mail.stats);
          const tools = organiseTools(mail.tools);
          if (!calendars.hasAccounts) return tools;
          const calendar = createCalendarTools({
            calendars,
            handles: new EventHandles(),
            timeZone,
            sourceMail: (id) => sourceMailOf(mailAccounts, handles, id),
            run: context,
            now: deps.auth.now,
          });
          made.stats.push(calendar.stats);
          return { ...tools, ...calendar.tools };
        },
      },
    );
    result.run = { status: run.status, steps: run.steps };
    for (const stats of made.stats) Object.assign(result, stats);
    return result;
  } finally {
    result.accounts =
      mailAccounts.accounts.length + mailAccounts.failedAccounts;
    await mailAccounts.finish();
    console.info("Inbox organised", {
      accounts: result.accounts,
      failedAccounts: result.failedAccounts,
      inboxMail: result.inboxMail,
      run: result.run,
      moved: result.moved,
      createdFolders: result.createdFolders,
      renamedFolders: result.renamedFolders,
      deletedFolders: result.deletedFolders,
      createdEvents: result.createdEvents,
      updatedEvents: result.updatedEvents,
      deletedEvents: result.deletedEvents,
    });
  }
}
