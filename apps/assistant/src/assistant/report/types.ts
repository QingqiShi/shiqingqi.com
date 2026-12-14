import type { CloseFailure } from "./close-todos.ts";

/** The mail a line or a to-do came from: enough to open it in the user's mail app, nothing of its content. */
export interface MailSource {
  accountId: string;
  /** The Message-ID header, in angle brackets. */
  messageId: string;
}

export interface ReportItem {
  text: string;
  source: MailSource | null;
  /** The to-do for this line, which the page shows in its place. */
  todoId?: string;
}

/**
 * - `written`: the model wrote the report.
 * - `no-mail`: no mail came that day, so there was nothing to write (version 1 only).
 * - `no-model`: no API key is set.
 * - `failed`: no mail account could be read, or the model wrote no report.
 */
export type ReportStatus = "written" | "no-mail" | "no-model" | "failed";

/** What a morning report of version 1 stored: one model call over the day's mail. */
export interface MorningReportContentV1 {
  version: 1;
  /** The local day whose mail the report read, `YYYY-MM-DD`: the day before the report's own date. */
  mailDate: string;
  status: ReportStatus;
  promptVersion: number | null;
  /** Null unless the model wrote the report. */
  headline: string | null;
  needsAction: ReportItem[];
  worthKnowing: ReportItem[];
  /** One sentence on the rest of the mail. */
  rest: string | null;
  /** The mails of the day that the assistant read. */
  mailCount: number;
  /** Of `mailCount`, the mails left out of the model's input, which has a size limit. */
  leftOut: number;
  /** Mails that were not read because the time ran out. At most this many; some may be of another day. */
  notRead: number;
  /** True when the time ran out before every mail account and folder was read. */
  ranOutOfTime: boolean;
  /** The user's mail accounts that could not be read. */
  unreadMailAccounts: { accountId: string; address: string }[];
}

/** One event of the user's calendar on the report's day. */
export interface AgendaItem {
  title: string;
  allDay: boolean;
  /** `YYYY-MM-DDTHH:mm` in the event's zone, or `YYYY-MM-DD` for an all-day event. */
  start: string;
  /** Null when the event gives none, or ends in another zone, such as a flight. */
  end: string | null;
  /** The event's zone when it is not the user's; else null. */
  timeZone: string | null;
  location: string | null;
  /** What the mail changes or adds to the event. */
  note: string | null;
}

/** What a morning report of version 2 stores: the report the agent submitted, and counts. */
export interface MorningReportContentV2 {
  version: 2;
  /**
   * The local day the report's mail starts on, `YYYY-MM-DD`: the day before
   * the report's own date, or the date of the report before it when days
   * without a report lie between. The mail runs from the report time on that
   * day to the report time on the report's date. Older reports of this
   * version covered this whole local day.
   */
  mailDate: string;
  status: Exclude<ReportStatus, "no-mail">;
  headline: string | null;
  /** Mail that needs the user, most urgent first. */
  needsAction: ReportItem[];
  worthKnowing: ReportItem[];
  rest: string | null;
  /** Today's events; null when the assistant has no calendar of the user or could not read it. */
  agenda: AgendaItem[] | null;
  /** True when the assistant has a calendar of the user and could not read it, so a null `agenda` does not mean a day without events. Older reports do not have this. */
  calendarUnread?: true;
  /** The mails of the report's window that the agent listed; no earlier mail that the report also covers. */
  mailCount: number;
  /** True when the time or the step limit made the agent submit early. */
  ranOutOfTime: boolean;
  unreadMailAccounts: { accountId: string; address: string }[];
  /** Open to-dos the agent closed because the mail shows they are done. */
  doneTodos: { id: string; title: string; reason: string }[];
  /** To-dos the agent tried to close that stay open, because their time block on the calendar could not be freed. Older reports do not have this. */
  keptOpenTodos?: { id: string; title: string; failure: CloseFailure }[];
  /** Open to-dos the agent made wait. Older reports do not have this. */
  waitingTodoIds?: string[];
  /** To-dos the agent moved back to open because the reply came. Older reports do not have this. */
  repliedTodoIds?: string[];
}

/** What a morning report stores: the model's words and counts, never the mail. */
export type MorningReportContent =
  MorningReportContentV1 | MorningReportContentV2;
