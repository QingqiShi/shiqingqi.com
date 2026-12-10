import { and, eq, isNull, ne } from "drizzle-orm";
import {
  RunCalendars,
  type CalendarDeps,
  type RunCalendar,
} from "#src/assistant/agent/calendar/run-calendars.ts";
import { CalendarRequestError } from "#src/assistant/calendar/caldav/calendar-request-error.ts";
import type { CalendarSession } from "#src/assistant/calendar/caldav/types.ts";
import {
  ASSISTANT_UID_DOMAIN,
  buildEventIcs,
  type EventTiming,
} from "#src/assistant/calendar/ics/build-event-ics.ts";
import {
  editEventIcs,
  IcsEditError,
} from "#src/assistant/calendar/ics/edit-event-ics.ts";
import { localTimeAt } from "#src/assistant/calendar/ics/instant-of.ts";
import { readIcsEvents } from "#src/assistant/calendar/ics/read-ics-events.ts";
import { mailAccounts, todos } from "#src/assistant/db/schema.ts";
import type { UserScope } from "#src/assistant/db/types.ts";
import { ownTodo } from "./own-todo.ts";
import { readReportSettings } from "./read-report-settings.ts";

/** The longest that one action of the user waits for the calendar. */
export const CALENDAR_TIMEOUT_MS = 20_000;

/** The start and end of a time block. */
interface TimeBlockTime {
  start: Date;
  end: Date;
}

/** Why a write of a time block did not happen. The to-do stays as it was, and only `calendar-gone` takes its time block off. */
export type TimeBlockDenied =
  | "not-found"
  | "no-calendar"
  | "calendar-unreachable"
  | "calendar-changed"
  | "calendar-gone"
  | "has-time-block"
  | "no-time-block"
  | "time-block-over";

const timeBlockColumns = {
  id: todos.id,
  title: todos.title,
  detail: todos.detail,
  sourceMessageId: todos.sourceMessageId,
  doneAt: todos.doneAt,
  accountId: todos.calendarAccountId,
  calendarUrl: todos.calendarUrl,
  href: todos.calendarHref,
  etag: todos.calendarEtag,
  start: todos.calendarStart,
};

/** The columns of a to-do without a time block. */
export const NO_TIME_BLOCK = {
  calendarAccountId: null,
  calendarUrl: null,
  calendarHref: null,
  calendarEtag: null,
  calendarStart: null,
  calendarEnd: null,
};

type Deps = CalendarDeps | null;

class CalendarUnreachable extends Error {
  constructor() {
    super("The calendar did not answer");
    this.name = "CalendarUnreachable";
  }
}

function isStatus(error: unknown, status: number) {
  return error instanceof CalendarRequestError && error.status === status;
}

/** Runs `work` on the calendar for one request of the user. Any failure counts as no answer from the calendar. */
async function reach<T>(work: () => Promise<T>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new CalendarUnreachable());
        }, CALENDAR_TIMEOUT_MS);
      }),
    ]);
  } catch (error) {
    console.error(
      "A to-do's calendar write failed",
      error instanceof Error ? error.message : String(error),
    );
    return "calendar-unreachable" as const;
  } finally {
    clearTimeout(timer);
  }
}

/** Logs in to the user's own iCloud accounts, and gives the session of each that answered. */
async function openCalendars({ db, userId }: UserScope, deps: Deps) {
  if (!deps) throw new CalendarUnreachable();
  const calendars = await RunCalendars.open(db, userId, deps);
  return calendars.load();
}

async function sessionOf(
  scope: UserScope,
  deps: Deps,
  accountId: string,
): Promise<CalendarSession> {
  const session = (await openCalendars(scope, deps)).sessions.get(accountId);
  if (!session) throw new CalendarUnreachable();
  return session;
}

/** The time in the user's zone, as the calendar shows it. */
function timingOf(
  { start, end }: TimeBlockTime,
  timeZone: string,
): EventTiming {
  return {
    allDay: false,
    start: localTimeAt(start.getTime(), timeZone),
    end: localTimeAt(end.getTime(), timeZone),
    timeZone,
    endTimeZone: timeZone,
  };
}

function readTimeBlock(scope: UserScope, todoId: string) {
  return scope.db
    .select(timeBlockColumns)
    .from(todos)
    .where(and(ownTodo(scope), eq(todos.id, todoId)))
    .then((rows) => rows.at(0));
}

/** Takes the time block off a to-do, whether or not it is deleted, when it still names this event. */
function clearTimeBlock(
  { db, userId }: UserScope,
  todoId: string,
  href: string,
) {
  return db
    .update(todos)
    .set(NO_TIME_BLOCK)
    .where(
      and(
        eq(todos.userId, userId),
        eq(todos.id, todoId),
        eq(todos.calendarHref, href),
      ),
    );
}

/** The calendar of a new time block: the default one, else the first that is the user's alone. */
function calendarForNewTimeBlock(calendars: readonly RunCalendar[]) {
  return (
    calendars.find((calendar) => calendar.isDefault) ??
    calendars.find((calendar) => !calendar.shared)
  );
}

/**
 * Makes the event. An earlier try of this request may have made it and lost the
 * answer. The retry then finds the event by its name, so it makes no second
 * event.
 */
async function createOrFind(
  session: CalendarSession,
  calendarUrl: string,
  name: string,
  data: string,
) {
  try {
    const created = await session.createEvent(calendarUrl, `${name}.ics`, data);
    return created.etag !== null
      ? created
      : {
          url: created.url,
          etag: (await session.getEvent(created.url))?.etag ?? null,
        };
  } catch (error) {
    if (!isStatus(error, 412)) throw error;
    const url = new URL(`${name}.ics`, calendarUrl).href;
    const found = await session.getEvent(url);
    if (!found) throw error;
    return { url, etag: found.etag };
  }
}

/** Adds a time block for an open to-do to the default calendar. The page makes `name`, so that a retry names the same event. */
async function addTimeBlock(
  scope: UserScope,
  deps: Deps,
  todoId: string,
  { name, ...time }: TimeBlockTime & { name: string },
  now: Date,
): Promise<{ calendar: string | null } | TimeBlockDenied> {
  if (time.end <= now) return "time-block-over";
  const open = and(ownTodo(scope), eq(todos.id, todoId), isNull(todos.doneAt));
  const row = (
    await scope.db.select(timeBlockColumns).from(todos).where(open)
  ).at(0);
  if (!row) return "not-found";
  if (row.accountId) {
    return row.href?.endsWith(`/${name}.ics`)
      ? { calendar: null }
      : "has-time-block";
  }
  const { timeZone } = await readReportSettings(scope);
  return reach(async () => {
    const { calendars, sessions, unavailable } = await openCalendars(
      scope,
      deps,
    );
    const calendar = calendarForNewTimeBlock(calendars);
    const session = calendar && sessions.get(calendar.accountId);
    if (!session) {
      return unavailable.length > 0 ? "calendar-unreachable" : "no-calendar";
    }
    const created = await createOrFind(
      session,
      calendar.url,
      name,
      buildEventIcs({
        uid: `${name}${ASSISTANT_UID_DOMAIN}`,
        title: row.title,
        timing: timingOf(time, timeZone),
        location: null,
        description: row.detail,
        url: null,
        sourceMessageId: row.sourceMessageId,
        alarms: [],
        now,
      }),
    );
    const stored = await scope.db
      .update(todos)
      .set({
        calendarAccountId: calendar.accountId,
        calendarUrl: calendar.url,
        calendarHref: created.url,
        calendarEtag: created.etag,
        calendarStart: time.start,
        calendarEnd: time.end,
        updatedAt: now,
      })
      .where(and(open, isNull(todos.calendarAccountId)))
      .returning({ id: todos.id });
    if (stored.length > 0) return { calendar: calendar.name };
    await session.deleteEvent(created.url, created.etag);
    return "not-found";
  });
}

/** The start and end of the event when `ics` holds one timed event with an end, no recurrence rule and no attendees, which the app can move without notifying other people; else null. */
function plainEventIn(ics: string, timeZone: string) {
  const events = readIcsEvents(ics, timeZone);
  const event = events.at(0);
  return events.length === 1 &&
    event &&
    !event.allDay &&
    event.end !== null &&
    !event.recurring &&
    !event.hasAttendees
    ? { start: event.start, end: event.end }
    : null;
}

/** Moves the event of an open to-do, and denies when it is not as the app left it. The title follows the to-do. */
async function moveTimeBlock(
  scope: UserScope,
  deps: Deps,
  todoId: string,
  time: TimeBlockTime,
  now: Date,
): Promise<TimeBlockDenied | null> {
  if (time.end <= now) return "time-block-over";
  const row = await readTimeBlock(scope, todoId);
  if (!row || row.doneAt) return "not-found";
  if (!row.accountId || !row.href) return "no-time-block";
  const { accountId, href, etag } = row;
  const { timeZone } = await readReportSettings(scope);
  return reach(async () => {
    const session = await sessionOf(scope, deps, accountId);
    const found = await session.getEvent(href);
    if (!found) {
      await clearTimeBlock(scope, todoId, href);
      return "calendar-gone";
    }
    if (
      etag === null ||
      found.etag !== etag ||
      !plainEventIn(found.data, timeZone)
    ) {
      return "calendar-changed";
    }
    let written: { etag: string | null };
    try {
      written = await session.updateEvent(
        href,
        editEventIcs(found.data, {
          title: row.title,
          timing: timingOf(time, timeZone),
          now,
        }),
        etag,
      );
    } catch (error) {
      if (error instanceof IcsEditError || isStatus(error, 412)) {
        return "calendar-changed";
      }
      if (isStatus(error, 404)) {
        await clearTimeBlock(scope, todoId, href);
        return "calendar-gone";
      }
      throw error;
    }
    await scope.db
      .update(todos)
      .set({
        calendarEtag:
          written.etag ?? (await session.getEvent(href))?.etag ?? null,
        calendarStart: time.start,
        calendarEnd: time.end,
        updatedAt: now,
      })
      .where(
        and(ownTodo(scope), eq(todos.id, todoId), eq(todos.calendarHref, href)),
      );
    return null;
  });
}

/**
 * Deletes the event only when it is as the app left it. A session deletes with
 * no condition when it gets no etag, so a row with no etag counts as changed.
 */
export async function deleteIfUnchanged(
  session: CalendarSession,
  href: string,
  etag: string | null,
): Promise<"freed" | "changed"> {
  if (etag === null) return "changed";
  try {
    await session.deleteEvent(href, etag);
    return "freed";
  } catch (error) {
    if (isStatus(error, 404)) return "freed";
    if (!isStatus(error, 412)) throw error;
    return (await session.getEvent(href)) ? "changed" : "freed";
  }
}

/** Takes the event off the calendar, and denies when it is not as the app left it. An event that is gone counts as done. */
async function removeTimeBlock(
  scope: UserScope,
  deps: Deps,
  todoId: string,
): Promise<TimeBlockDenied | null> {
  const row = await readTimeBlock(scope, todoId);
  if (!row) return "not-found";
  if (!row.accountId || !row.href) return "no-time-block";
  const { accountId, href, etag } = row;
  return reach(async () => {
    const session = await sessionOf(scope, deps, accountId);
    if ((await deleteIfUnchanged(session, href, etag)) === "changed") {
      return "calendar-changed";
    }
    await clearTimeBlock(scope, todoId, href);
    return null;
  });
}

/**
 * Keeps the event as the calendar holds it now, after a write found that it
 * changed. A later write sends the new etag. When the app cannot move the event
 * any more, for example because it now has attendees, the event stays on the
 * calendar and the to-do loses its time block.
 */
async function adoptTimeBlock(
  scope: UserScope,
  deps: Deps,
  todoId: string,
  now: Date,
): Promise<TimeBlockDenied | null> {
  const row = await readTimeBlock(scope, todoId);
  if (!row) return "not-found";
  if (!row.accountId || !row.href) return "no-time-block";
  const { accountId, href } = row;
  const { timeZone } = await readReportSettings(scope);
  return reach(async () => {
    const session = await sessionOf(scope, deps, accountId);
    const found = await session.getEvent(href);
    const event = found && plainEventIn(found.data, timeZone);
    if (!event) {
      await clearTimeBlock(scope, todoId, href);
      return found ? null : "calendar-gone";
    }
    await scope.db
      .update(todos)
      .set({
        calendarEtag: found.etag,
        calendarStart: new Date(event.start),
        calendarEnd: new Date(event.end),
        updatedAt: now,
      })
      .where(
        and(ownTodo(scope), eq(todos.id, todoId), eq(todos.calendarHref, href)),
      );
    return null;
  });
}

/** True when the user can put a to-do on a calendar. */
export async function hasCalendarAccount({ db, userId }: UserScope) {
  const accounts = await db.$count(
    mailAccounts,
    and(
      eq(mailAccounts.userId, userId),
      eq(mailAccounts.provider, "icloud"),
      ne(mailAccounts.status, "reconnect"),
    ),
  );
  return accounts > 0;
}

/** What the user can do with the time a to-do holds. Each takes the user from the session. */
export const todoCalendarTimeBlocks = {
  add: addTimeBlock,
  move: moveTimeBlock,
  remove: removeTimeBlock,
  adopt: adoptTimeBlock,
};
