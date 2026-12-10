import { makeAuthTables } from "@tuja/server-auth/make-auth-tables";
import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  customType,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import type { AgentRunProgress } from "../agent/agent-activity.ts";
import type { TodoChanges } from "../agent/todos/types.ts";
import type { AgentStepRecord, AgentUsage } from "../agent/types.ts";
import type {
  MorningReportContent,
  MorningReportContentV2,
} from "../report/types.ts";

const bytea = customType<{ data: Uint8Array; driverData: Uint8Array }>({
  dataType: () => "bytea",
});

export const DEFAULT_TIME_ZONE = "Europe/London";
export const DEFAULT_REPORT_HOUR = 8;

export const USER_LOCALES = ["en", "zh"] as const;
export type UserLocale = (typeof USER_LOCALES)[number];

function createdAt() {
  return timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
}

function updatedAt() {
  return timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();
}

export const users = pgTable("users", {
  id: uuid("id").primaryKey(),
  displayName: text("display_name").notNull(),
  /** Lower case, and confirmed with an emailed code. Null until the user sets it in Settings. */
  email: text("email").unique(),
  createdAt: createdAt(),
});

/** The sign-in tables that every app has. */
export const { emailCodes, signUps, recoveries, passkeys, sessions } =
  makeAuthTables(() => users.id);

function userId() {
  return uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" });
}

export const userSettings = pgTable(
  "user_settings",
  {
    userId: userId().primaryKey(),
    timeZone: text("time_zone").notNull().default(DEFAULT_TIME_ZONE),
    /** The local hour of the morning report. */
    reportHour: smallint("report_hour").notNull().default(DEFAULT_REPORT_HOUR),
    /** The language of the pages and of the reports the model writes. */
    locale: text("locale", { enum: USER_LOCALES }).notNull().default("en"),
    /** Off until the user turns it on: then a cron runs an agent that files the inbox mail. */
    organiseEnabled: boolean("organise_enabled").notNull().default(false),
    /** The user's own instructions for the organise agent. */
    organiseInstructions: text("organise_instructions").notNull().default(""),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check(
      "user_settings_report_hour_check",
      sql`${t.reportHour} between 0 and 23`,
    ),
  ],
);

const MAIL_PROVIDERS = ["icloud", "gmail", "outlook"] as const;
export type MailProvider = (typeof MAIL_PROVIDERS)[number];

const MAIL_ACCOUNT_STATUSES = ["ok", "error", "reconnect"] as const;
export type MailAccountStatus = (typeof MAIL_ACCOUNT_STATUSES)[number];

/** A connected mail account. `credential` is sealed with `ASSISTANT_CREDENTIAL_KEY` (see `account-credential.ts`). */
export const mailAccounts = pgTable(
  "mail_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userId(),
    provider: text("provider", { enum: MAIL_PROVIDERS }).notNull(),
    /** Lower case. The IMAP login name. */
    address: text("address").notNull(),
    credential: bytea("credential").notNull(),
    /** `reconnect` when only connecting again fixes the stored login, for example when the provider keeps refusing it. */
    status: text("status", { enum: MAIL_ACCOUNT_STATUSES })
      .notNull()
      .default("ok"),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    lastErrorCode: text("last_error_code"),
    lastErrorMessage: text("last_error_message"),
    lastErrorAt: timestamp("last_error_at", { withTimezone: true }),
    /** The last write to the mail account that failed. A later write run with no failure clears it. */
    writeErrorCode: text("write_error_code"),
    writeErrorMessage: text("write_error_message"),
    writeErrorAt: timestamp("write_error_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("mail_accounts_address_key").on(t.userId, t.provider, t.address),
  ],
);

/**
 * The morning report of one local day: what the model wrote about the mail
 * of the 24 hours before the report hour. It holds no mail, only the model's
 * words, counts and the Message-IDs that its lines link to.
 */
export const morningReports = pgTable(
  "morning_reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userId(),
    /** The day of the report in the user's time zone, `YYYY-MM-DD`. */
    localDate: date("local_date", { mode: "string" }).notNull(),
    content: jsonb("content").$type<MorningReportContent>().notNull(),
    /** Null when no model wrote the report. */
    modelId: text("model_id"),
    builtAt: timestamp("built_at", { withTimezone: true }).notNull(),
    notifiedAt: timestamp("notified_at", { withTimezone: true }),
    /** When the user first opened the report on the home page. */
    seenAt: timestamp("seen_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [unique("morning_reports_date_key").on(t.userId, t.localDate)],
);

const TODO_CREATORS = ["user", "report"] as const;
export type TodoCreator = (typeof TODO_CREATORS)[number];

const TODO_EDITABLE_FIELDS = [
  "title",
  "detail",
  "dueDate",
  "startDate",
  "waitingOn",
  "followUpDate",
] as const;
export type TodoEditableField = (typeof TODO_EDITABLE_FIELDS)[number];

/**
 * A to-do that the user wrote, or that a morning report found in the mail. For
 * a to-do from mail, it keeps only the mail account and the Message-ID, so that
 * the page can open the mail.
 */
export const todos = pgTable(
  "todos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userId(),
    title: text("title").notNull(),
    detail: text("detail"),
    dueDate: date("due_date", { mode: "string" }),
    /** The day the to-do joins the Today list. It can be earlier than the due date. */
    startDate: date("start_date", { mode: "string" }),
    /** The to-do's place in the list, as the user ordered it. A new row takes the next value, so it goes last. */
    position: integer("position").notNull().generatedByDefaultAsIdentity(),
    /** Who or what the to-do waits on. The to-do is waiting while this is set. */
    waitingOn: text("waiting_on"),
    /** The day a waiting to-do comes back to the Today list. */
    followUpDate: date("follow_up_date", { mode: "string" }),
    /** When the wait began. Only a mail that arrives later can be the reply. */
    waitingSince: timestamp("waiting_since", { withTimezone: true }),
    /** Why the report agent made the to-do wait, or ended the wait. Null when the user made the last of these changes. */
    waitingNote: text("waiting_note"),
    /** The mail account whose calendar holds the event of the to-do's time block. Set while the to-do has a time block. */
    calendarAccountId: uuid("calendar_account_id").references(
      () => mailAccounts.id,
      { onDelete: "set null" },
    ),
    /** The calendar that holds that event. */
    calendarUrl: text("calendar_url"),
    calendarHref: text("calendar_href"),
    /** The event's etag after the app's last write. A later write that finds a different etag changes nothing. */
    calendarEtag: text("calendar_etag"),
    calendarStart: timestamp("calendar_start", { withTimezone: true }),
    calendarEnd: timestamp("calendar_end", { withTimezone: true }),
    sourceAccountId: uuid("source_account_id").references(
      () => mailAccounts.id,
      { onDelete: "set null" },
    ),
    /** The Message-ID header of the mail, in angle brackets. */
    sourceMessageId: text("source_message_id"),
    createdReportId: uuid("created_report_id").references(
      () => morningReports.id,
      { onDelete: "set null" },
    ),
    createdBy: text("created_by", { enum: TODO_CREATORS })
      .notNull()
      .default("report"),
    /** The fields that the user has set. The report agent leaves them as they are. */
    userEditedFields: text("user_edited_fields", {
      enum: TODO_EDITABLE_FIELDS,
    })
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** The deleted to-do that a new mail about the same matter brought back. */
    reAddsTodoId: uuid("re_adds_todo_id").references(
      (): AnyPgColumn => todos.id,
      { onDelete: "set null" },
    ),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    doneAt: timestamp("done_at", { withTimezone: true }),
    /** Why the report agent closed the to-do. Null when the user closed it, or when it is open. */
    doneReason: text("done_reason"),
    /** When the user deleted the to-do. The row stays, so that the agent does not add it again. */
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    /** When the user said the report should not have added the to-do. Only a deleted row has this. */
    rejectedAt: timestamp("rejected_at", { withTimezone: true }),
    /** Why, in the user's words. */
    rejectionNote: text("rejection_note"),
    /** When the user undid the report's add on the activity page. The row counts as deleted, but the user did not delete it, so the report agent is not told that the user deleted it. */
    addUndoneAt: timestamp("add_undone_at", { withTimezone: true }),
  },
  (t) => [
    index("todos_open_idx")
      .on(t.userId, t.createdAt)
      .where(sql`${t.doneAt} is null`),
    index("todos_report_idx").on(t.createdReportId),
    check("todos_start_not_after_due", sql`${t.startDate} <= ${t.dueDate}`),
    check(
      "todos_calendar_time_block_whole",
      sql`(${t.calendarHref} is null) = (${t.calendarUrl} is null) and (${t.calendarHref} is null) = (${t.calendarStart} is null) and (${t.calendarHref} is null) = (${t.calendarEnd} is null) and (${t.calendarHref} is not null or ${t.calendarAccountId} is null)`,
    ),
    check(
      "todos_follow_up_needs_waiting",
      sql`${t.followUpDate} is null or ${t.waitingOn} is not null`,
    ),
    check(
      "todos_waiting_has_since",
      sql`(${t.waitingOn} is null) = (${t.waitingSince} is null)`,
    ),
    check(
      "todos_rejected_is_deleted",
      sql`${t.rejectedAt} is null or ${t.deletedAt} is not null`,
    ),
    check(
      "todos_rejection_note_needs_rejected",
      sql`${t.rejectionNote} is null or ${t.rejectedAt} is not null`,
    ),
    check(
      "todos_add_undone_is_deleted",
      sql`${t.addUndoneAt} is null or ${t.deletedAt} is not null`,
    ),
  ],
);

/**
 * One item of a to-do's checklist. Only the user writes these. An id is unique
 * only within its to-do.
 */
export const todoChecklistItems = pgTable(
  "todo_checklist_items",
  {
    id: uuid("id").notNull(),
    userId: userId(),
    todoId: uuid("todo_id")
      .notNull()
      .references(() => todos.id, { onDelete: "cascade" }),
    text: text("text").notNull(),
    done: boolean("done").notNull().default(false),
    /** The item's place in the checklist, as the user ordered it. A new row takes the next value, so it goes last. */
    position: integer("position").notNull().generatedByDefaultAsIdentity(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.todoId, t.id] })],
);

/**
 * A token that lets a client without a session add a to-do, such as an iOS
 * Shortcut. The client holds `<id>.<secret>`, and the row keeps only the hash of
 * the secret. `window_started_at` and `window_count` hold the token's rate limit.
 */
export const captureTokens = pgTable(
  "capture_tokens",
  {
    id: uuid("id").primaryKey(),
    userId: userId(),
    tokenHash: bytea("token_hash").notNull(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    windowStartedAt: timestamp("window_started_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    windowCount: integer("window_count").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("capture_tokens_user_idx").on(t.userId)],
);

/** One device that receives the morning report notification. */
export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userId(),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    userAgent: text("user_agent").notNull().default(""),
    lastSentAt: timestamp("last_sent_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [unique("push_subscriptions_endpoint_key").on(t.userId, t.endpoint)],
);

const REPORT_PREVIEW_STATUSES = ["running", "done", "failed"] as const;

/**
 * Why a preview has no result. `no-report`: the agent submitted nothing.
 * `error`: the run stopped on an error.
 */
const REPORT_PREVIEW_ERRORS = [
  "no-model",
  "no-mail-account",
  "no-report",
  "error",
] as const;
export type ReportPreviewError = (typeof REPORT_PREVIEW_ERRORS)[number];

/**
 * The latest preview of the user's next morning report. Each new preview
 * overwrites it. A preview stores nothing else besides its `agent_runs` row:
 * what the report would say and the to-do changes it would make, never the mail.
 */
export const morningReportPreviews = pgTable("morning_report_previews", {
  userId: userId().primaryKey(),
  status: text("status", { enum: REPORT_PREVIEW_STATUSES }).notNull(),
  /** The day of the report it previews in the user's time zone, `YYYY-MM-DD`. */
  localDate: date("local_date", { mode: "string" }).notNull(),
  content: jsonb("content").$type<MorningReportContentV2>(),
  todoChanges: jsonb("todo_changes").$type<TodoChanges>(),
  error: text("error", { enum: REPORT_PREVIEW_ERRORS }),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
  builtAt: timestamp("built_at", { withTimezone: true }),
});

const AGENT_TASKS = ["organise", "report", "report-preview"] as const;
export type AgentTask = (typeof AGENT_TASKS)[number];

/** `limit-reached`: the run reached its step or time limit before the model finished. */
const AGENT_RUN_STATUSES = [
  "running",
  "done",
  "limit-reached",
  "failed",
] as const;
export type AgentRunStatus = (typeof AGENT_RUN_STATUSES)[number];

/** One run of an agent for a user: what the model did and said, step by step. */
export const agentRuns = pgTable(
  "agent_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userId(),
    task: text("task", { enum: AGENT_TASKS }).notNull(),
    status: text("status", { enum: AGENT_RUN_STATUSES })
      .notNull()
      .default("running"),
    modelId: text("model_id").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    /** The model's last words: what it says it did. */
    finalText: text("final_text"),
    /** The steps. Each text, tool input and tool output is cut short. */
    transcript: jsonb("transcript")
      .$type<AgentStepRecord[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    usage: jsonb("usage").$type<AgentUsage>(),
    errorMessage: text("error_message"),
    /** What the run is doing now. Null before its first tool call and after it ends. */
    progress: jsonb("progress").$type<AgentRunProgress>(),
    createdAt: createdAt(),
  },
  (t) => [index("agent_runs_user_idx").on(t.userId, t.startedAt)],
);

export const TODO_ACTION_KINDS = [
  "add_todo",
  "update_todo",
  "complete_todo",
  "mark_waiting",
  "reply_came",
] as const;
export type TodoActionKind = (typeof TODO_ACTION_KINDS)[number];

const AGENT_ACTION_KINDS = [
  "create_folder",
  "rename_folder",
  "delete_folder",
  "move",
  "mark_read",
  "mark_unread",
  "flag",
  "unflag",
  "create_event",
  "update_event",
  "delete_event",
  ...TODO_ACTION_KINDS,
] as const;
export type AgentActionKind = (typeof AGENT_ACTION_KINDS)[number];

/**
 * One change that an agent made: one row per change. The row holds what is
 * needed to find the mail, event or to-do again and to undo the change. For an
 * event, the mail columns name the mail it came from, and `detail` holds the
 * calendar, the event's href and, before an update or a delete, its ICS. For a
 * to-do, `detail` holds `TodoActionDetail`.
 */
export const agentActions = pgTable(
  "agent_actions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => agentRuns.id, { onDelete: "cascade" }),
    userId: userId(),
    /** The mail account, or the iCloud account whose calendar changed. */
    accountId: uuid("account_id").references(() => mailAccounts.id, {
      onDelete: "set null",
    }),
    kind: text("kind", { enum: AGENT_ACTION_KINDS }).notNull(),
    /** The Message-ID header of the mail, in angle brackets; null for a folder. */
    messageId: text("message_id"),
    subject: text("subject"),
    sender: text("sender"),
    /** The folder the mail was in. For a move, the folder it left. For a renamed or deleted folder, its old path. */
    fromFolder: text("from_folder"),
    /** For a move, the folder the mail went to. For a new or renamed folder, its path. */
    toFolder: text("to_folder"),
    detail: jsonb("detail").$type<Record<string, unknown>>(),
    /** Why the agent did it, in its own words. */
    reason: text("reason").notNull(),
    createdAt: createdAt(),
    undoneAt: timestamp("undone_at", { withTimezone: true }),
  },
  (t) => [
    index("agent_actions_user_idx").on(t.userId, t.createdAt),
    index("agent_actions_run_idx").on(t.runId),
  ],
);

export const schema = {
  users,
  passkeys,
  sessions,
  emailCodes,
  signUps,
  recoveries,
  captureTokens,
  userSettings,
  mailAccounts,
  pushSubscriptions,
  morningReports,
  morningReportPreviews,
  todos,
  todoChecklistItems,
  agentRuns,
  agentActions,
};
