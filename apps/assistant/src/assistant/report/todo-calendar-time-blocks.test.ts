import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { verifiedSession } from "#src/assistant/auth/verified-session.ts";
import { CalendarRequestError } from "#src/assistant/calendar/caldav/calendar-request-error.ts";
import type { CalendarConnector } from "#src/assistant/calendar/caldav/types.ts";
import { buildEventIcs } from "#src/assistant/calendar/ics/build-event-ics.ts";
import { parseLocalTime } from "#src/assistant/calendar/ics/instant-of.ts";
import {
  createFakeCalendarServer,
  type FakeCalendarServer,
} from "#src/assistant/calendar/testing/create-fake-calendar-server.ts";
import { mailAccounts, todos, userSettings } from "#src/assistant/db/schema.ts";
import { scopeTo } from "#src/assistant/db/scope-to.ts";
import {
  createTestDb,
  type TestDb,
} from "#src/assistant/db/testing/create-test-db.ts";
import {
  insertAccount,
  insertUser,
  mailDeps,
} from "#src/assistant/mail/testing/insert-account.ts";
import { makeTodoHandlers } from "./make-todo-handlers.ts";
import { listTodos } from "./read-report.ts";

const ORIGIN = "http://localhost:3000";
const NOW = new Date("2026-11-02T09:00:00Z");
const TIME = {
  start: "2026-11-03T14:00:00.000Z",
  end: "2026-11-03T15:00:00.000Z",
};
const LATER = {
  start: "2026-11-04T16:00:00.000Z",
  end: "2026-11-04T16:30:00.000Z",
};

let db: TestDb;
let userId: string;
let accountId: string;
let server: FakeCalendarServer;
let calendarUrl: string;
let handlers: ReturnType<typeof makeTodoHandlers>;

const calendarDeps = () => ({
  calendarConnector: server.connector,
  auth: mailDeps({ connector: () => Promise.reject(new Error("No mail")) })
    .auth,
});

beforeEach(async () => {
  db = await createTestDb();
  userId = await insertUser(db);
  accountId = await insertAccount(db, userId);
  await db.insert(userSettings).values({ userId, timeZone: "Asia/Tokyo" });
  server = createFakeCalendarServer({
    user: "me@icloud.com",
    password: "app-password",
  });
  server.addCalendar("Shared", { shared: true });
  calendarUrl = server.addCalendar("Home", { isDefault: true });
  handlers = handlersOf(userId);
});

afterEach(async () => {
  await db.close();
});

function handlersOf(userId: string, now = NOW) {
  return makeTodoHandlers({
    isConfigured: () => true,
    userScope: (session) => scopeTo(db, session.userId),
    getCalendarDeps: calendarDeps,
    getSession: () =>
      Promise.resolve(verifiedSession({ sessionId: randomUUID(), userId })),
    now: () => now,
  });
}

function request(method: string, body?: unknown) {
  return new Request(`${ORIGIN}/api/todos`, {
    method,
    headers: { Origin: ORIGIN, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function insertTodo(values: Partial<typeof todos.$inferInsert> = {}) {
  const [row] = await db
    .insert(todos)
    .values({ userId, title: "Write the essay", ...values })
    .returning();
  return row;
}

async function stored(id: string) {
  const [row] = await db.select().from(todos).where(eq(todos.id, id));
  return row;
}

function addTimeBlock(id: string, time = TIME, name: string = randomUUID()) {
  return handlers.addTimeBlock(request("POST", { name, time }), id);
}

async function todoWithTimeBlock(
  values: Partial<typeof todos.$inferInsert> = {},
) {
  const { id } = await insertTodo(values);
  expect((await addTimeBlock(id)).status).toBe(201);
  const [event] = server.events(calendarUrl);
  return { id, event };
}

/** The user changes the event in another app. */
function changeInCalendar(url: string, title = "Changed elsewhere") {
  const name = new URL(url).pathname.split("/").at(-1) ?? "";
  server.putEvent(
    calendarUrl,
    name,
    buildEventIcs({
      uid: `${name}@elsewhere`,
      title,
      timing: {
        allDay: false,
        start: parseLocalTime("2026-11-05T10:00"),
        end: parseLocalTime("2026-11-05T11:00"),
        timeZone: "UTC",
        endTimeZone: "UTC",
      },
      location: null,
      description: null,
      url: null,
      sourceMessageId: null,
      alarms: [],
      now: NOW,
    }),
  );
}

describe("a time block that the user sets", () => {
  it("makes an event on the default calendar at that time in the user's zone, and stores where it is", async () => {
    const { id } = await insertTodo({ detail: "Two pages" });
    const response = await addTimeBlock(id);

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ calendar: "Home" });
    const [event] = server.events(calendarUrl);
    expect(event.data).toContain("DTSTART;TZID=Asia/Tokyo:20261103T230000");
    expect(event.data).toContain("DTEND;TZID=Asia/Tokyo:20261104T000000");
    expect(event.data).toContain("SUMMARY:Write the essay");
    expect(event.data).toContain("DESCRIPTION:Two pages");
    expect(await stored(id)).toMatchObject({
      calendarAccountId: accountId,
      calendarUrl,
      calendarHref: event.url,
      calendarEtag: event.etag,
      calendarStart: new Date(TIME.start),
      calendarEnd: new Date(TIME.end),
    });
    const { open } = await listTodos(scopeTo(db, userId));
    expect(open[0].calendarTimeBlock).toEqual({
      start: new Date(TIME.start),
      end: new Date(TIME.end),
    });
  });

  it("does not make a second event when the answer to the first try was lost", async () => {
    const { id } = await insertTodo();
    const name = randomUUID();
    server.putEvent(calendarUrl, `${name}.ics`, "BEGIN:VCALENDAR");

    expect((await addTimeBlock(id, TIME, name)).status).toBe(201);
    expect((await addTimeBlock(id, TIME, name)).status).toBe(201);

    const events = server.events(calendarUrl);
    expect(events).toHaveLength(1);
    expect((await stored(id)).calendarHref).toBe(events[0].url);
  });

  it("denies a second time block, a time that is over and a closed to-do, and writes nothing", async () => {
    const { id } = await todoWithTimeBlock();
    expect((await addTimeBlock(id, LATER)).status).toBe(409);

    const other = await insertTodo();
    const over = {
      start: "2026-11-01T14:00:00.000Z",
      end: "2026-11-01T15:00:00.000Z",
    };
    expect((await addTimeBlock(other.id, over)).status).toBe(409);

    const closed = await insertTodo({ doneAt: NOW });
    expect((await addTimeBlock(closed.id)).status).toBe(404);

    expect(server.events(calendarUrl)).toHaveLength(1);
  });

  it("does not reach a to-do of another user", async () => {
    const stranger = handlersOf(await insertUser(db));
    const { id, event } = await todoWithTimeBlock();
    const timeBlock = await stored(id);

    const answers = await Promise.all([
      stranger.addTimeBlock(
        request("POST", { name: randomUUID(), time: LATER }),
        id,
      ),
      stranger.moveTimeBlock(request("PUT", LATER), id),
      stranger.removeTimeBlock(request("DELETE"), id),
      stranger.adoptTimeBlock(request("PATCH"), id),
    ]);

    expect(answers.map(({ status }) => status)).toEqual([404, 404, 404, 404]);
    expect(server.events(calendarUrl)).toEqual([event]);
    expect(await stored(id)).toEqual(timeBlock);
  });

  it("says that there is no calendar when the user has no iCloud account", async () => {
    const stranger = await insertUser(db);
    const [row] = await db
      .insert(todos)
      .values({ userId: stranger, title: "Plan" })
      .returning();

    const response = await handlersOf(stranger).addTimeBlock(
      request("POST", { name: randomUUID(), time: TIME }),
      row.id,
    );

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "no-calendar" });
  });

  it("moves the event with the etag that it knows", async () => {
    const { id, event } = await todoWithTimeBlock();

    const moved = await handlers.moveTimeBlock(request("PUT", LATER), id);

    expect(moved.status).toBe(204);
    const [after] = server.events(calendarUrl);
    expect(after.url).toBe(event.url);
    expect(after.data).toContain("DTSTART;TZID=Asia/Tokyo:20261105T010000");
    expect(await stored(id)).toMatchObject({
      calendarEtag: after.etag,
      calendarStart: new Date(LATER.start),
    });
  });

  it("denies a move and a removal of an event that changed, and overwrites nothing", async () => {
    const { id, event } = await todoWithTimeBlock();
    changeInCalendar(event.url);
    const [changed] = server.events(calendarUrl);
    const timeBlock = await stored(id);

    const moved = await handlers.moveTimeBlock(request("PUT", LATER), id);
    const removed = await handlers.removeTimeBlock(request("DELETE"), id);

    expect(moved.status).toBe(409);
    expect(await moved.json()).toEqual({ error: "calendar-changed" });
    expect(removed.status).toBe(409);
    expect(server.events(calendarUrl)).toEqual([changed]);
    expect(await stored(id)).toEqual(timeBlock);
  });

  it("keeps the event as the calendar holds it when the user asks, and a later move then goes through", async () => {
    const { id, event } = await todoWithTimeBlock();
    changeInCalendar(event.url);

    expect((await handlers.adoptTimeBlock(request("PATCH"), id)).status).toBe(
      204,
    );

    expect(await stored(id)).toMatchObject({
      calendarStart: new Date("2026-11-05T10:00:00Z"),
      calendarEnd: new Date("2026-11-05T11:00:00Z"),
      calendarEtag: server.events(calendarUrl)[0].etag,
    });
    expect(
      (await handlers.moveTimeBlock(request("PUT", LATER), id)).status,
    ).toBe(204);
  });

  it("drops the time block of an event that now has attendees, and leaves the event as it is", async () => {
    const { id, event } = await todoWithTimeBlock();
    server.putEvent(
      calendarUrl,
      new URL(event.url).pathname.split("/").at(-1) ?? "",
      event.data.replace(
        "END:VEVENT",
        "ATTENDEE:mailto:someone@example.com\r\nEND:VEVENT",
      ),
    );
    const [changed] = server.events(calendarUrl);

    expect((await handlers.adoptTimeBlock(request("PATCH"), id)).status).toBe(
      204,
    );

    expect((await stored(id)).calendarHref).toBeNull();
    expect(server.events(calendarUrl)).toEqual([changed]);
  });

  it("takes the time block away when the event is gone from the calendar", async () => {
    const { id } = await todoWithTimeBlock();
    const session = await server.connector({
      user: "me@icloud.com",
      pass: "app-password",
    });
    const [event] = server.events(calendarUrl);
    await session.deleteEvent(event.url, event.etag);

    const moved = await handlers.moveTimeBlock(request("PUT", LATER), id);

    expect(await moved.json()).toEqual({ error: "calendar-gone" });
    expect((await stored(id)).calendarHref).toBeNull();
  });

  it("removes the event and the time block", async () => {
    const { id } = await todoWithTimeBlock();

    expect((await handlers.removeTimeBlock(request("DELETE"), id)).status).toBe(
      204,
    );

    expect(server.events(calendarUrl)).toEqual([]);
    expect((await stored(id)).calendarAccountId).toBeNull();
  });

  it("says that the calendar did not answer, and keeps the row as it was", async () => {
    const { id } = await insertTodo();
    server.state.failNextWrites = 1;

    const response = await addTimeBlock(id);

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "calendar-unreachable" });
    expect((await stored(id)).calendarHref).toBeNull();
  });
});

describe("a to-do that ends while it has a time block", () => {
  it("frees a future time block when the to-do closes or is deleted", async () => {
    const closing = await todoWithTimeBlock();
    const closed = await handlers.update(
      request("PATCH", { done: true }),
      closing.id,
    );
    expect(await closed.json()).toEqual({ freed: [closing.id] });
    expect(server.events(calendarUrl)).toEqual([]);
    expect((await stored(closing.id)).calendarHref).toBeNull();
    expect((await stored(closing.id)).doneAt).toEqual(NOW);

    const deleting = await todoWithTimeBlock();
    const deleted = await handlers.delete(request("DELETE"), deleting.id);
    expect(await deleted.json()).toEqual({ freed: [deleting.id] });
    expect(server.events(calendarUrl)).toEqual([]);
    expect((await stored(deleting.id)).deletedAt).toEqual(NOW);
  });

  it("frees the time blocks of many in one request", async () => {
    const first = await insertTodo();
    const second = await insertTodo();
    await addTimeBlock(first.id);
    await addTimeBlock(second.id, LATER);

    const response = await handlers.bulk(
      request("POST", { action: "done", ids: [first.id, second.id] }),
    );

    const body = (await response.json()) as {
      closed: string[];
      freed: string[];
    };
    expect(body.closed).toHaveLength(2);
    expect(body.freed.toSorted()).toEqual([first.id, second.id].toSorted());
    expect(server.events(calendarUrl)).toEqual([]);
  });

  it("keeps a time block that has begun, as a record of the time", async () => {
    const { id, event } = await todoWithTimeBlock();

    const response = await handlersOf(
      userId,
      new Date("2026-11-03T14:30:00Z"),
    ).update(request("PATCH", { done: true }), id);

    expect(response.status).toBe(204);
    expect(server.events(calendarUrl)).toEqual([event]);
    expect((await stored(id)).calendarHref).toBe(event.url);
  });

  it("keeps the to-do open and its event in place when the calendar fails", async () => {
    const { id, event } = await todoWithTimeBlock();
    server.state.failNextWrites = 1;

    const closed = await handlers.update(
      request("PATCH", { done: true, title: "Write the long essay" }),
      id,
    );

    expect(closed.status).toBe(502);
    expect(await closed.json()).toEqual({ error: "calendar-unreachable" });
    expect(await stored(id)).toMatchObject({
      doneAt: null,
      title: "Write the essay",
      calendarHref: event.url,
    });
    expect(server.events(calendarUrl)).toEqual([event]);

    server.state.failNextWrites = 1;
    const deleted = await handlers.delete(request("DELETE"), id);
    expect(deleted.status).toBe(502);
    expect((await stored(id)).deletedAt).toBeNull();
  });

  it("closes or deletes none of many when one event cannot be freed", async () => {
    const first = await insertTodo();
    const second = await insertTodo();
    await addTimeBlock(first.id);
    await addTimeBlock(second.id, LATER);
    const events = server.events(calendarUrl);

    for (const action of ["done", "delete"]) {
      server.state.failNextWrites = 1;
      const response = await handlers.bulk(
        request("POST", { action, ids: [first.id, second.id] }),
      );

      expect(response.status).toBe(502);
      for (const { id } of [first, second]) {
        expect(await stored(id)).toMatchObject({
          doneAt: null,
          deletedAt: null,
        });
        expect((await stored(id)).calendarHref).not.toBeNull();
      }
      expect(server.events(calendarUrl)).toEqual(events);
    }
  });

  it("asks to connect the mail account again when no login to the calendar works, and changes nothing", async () => {
    const { id, event } = await todoWithTimeBlock();
    const offline = makeTodoHandlers({
      isConfigured: () => true,
      userScope: (session) => scopeTo(db, session.userId),
      getCalendarDeps: () => null,
      getSession: () =>
        Promise.resolve(verifiedSession({ sessionId: randomUUID(), userId })),
      now: () => NOW,
    });

    const closed = await offline.update(request("PATCH", { done: true }), id);

    expect(closed.status).toBe(409);
    expect(await closed.json()).toEqual({ error: "calendar-disconnected" });
    expect((await stored(id)).doneAt).toBeNull();
    expect(server.events(calendarUrl)).toEqual([event]);

    await db
      .update(mailAccounts)
      .set({ status: "reconnect" })
      .where(eq(mailAccounts.id, accountId));
    const deleted = await handlers.delete(request("DELETE"), id);
    expect(await deleted.json()).toEqual({ error: "calendar-disconnected" });
    expect((await stored(id)).deletedAt).toBeNull();
  });

  it("says that the calendar did not answer when its login fails on the network", async () => {
    const { id, event } = await todoWithTimeBlock();
    const downHandlers = makeTodoHandlers({
      isConfigured: () => true,
      userScope: (session) => scopeTo(db, session.userId),
      getCalendarDeps: () => ({
        ...calendarDeps(),
        calendarConnector: () => Promise.reject(new Error("fetch failed")),
      }),
      getSession: () =>
        Promise.resolve(verifiedSession({ sessionId: randomUUID(), userId })),
      now: () => NOW,
    });

    const closed = await downHandlers.update(
      request("PATCH", { done: true }),
      id,
    );

    expect(await closed.json()).toEqual({ error: "calendar-unreachable" });
    expect((await stored(id)).doneAt).toBeNull();
    expect(server.events(calendarUrl)).toEqual([event]);
  });

  it("closes a to-do whose event is gone from the calendar already", async () => {
    const { id } = await todoWithTimeBlock();
    const goneConnector: CalendarConnector = async (auth) => ({
      ...(await server.connector(auth)),
      deleteEvent: () =>
        Promise.reject(new CalendarRequestError("DELETE", 404)),
    });
    const goneHandlers = makeTodoHandlers({
      isConfigured: () => true,
      userScope: (session) => scopeTo(db, session.userId),
      getCalendarDeps: () => ({
        ...calendarDeps(),
        calendarConnector: goneConnector,
      }),
      getSession: () =>
        Promise.resolve(verifiedSession({ sessionId: randomUUID(), userId })),
      now: () => NOW,
    });

    const closed = await goneHandlers.update(
      request("PATCH", { done: true }),
      id,
    );

    expect(await closed.json()).toEqual({ freed: [id] });
    expect(await stored(id)).toMatchObject({ doneAt: NOW, calendarHref: null });
  });

  it("leaves an event that changed, and the to-do lets it go", async () => {
    const { id, event } = await todoWithTimeBlock();
    changeInCalendar(event.url);
    const [changed] = server.events(calendarUrl);

    const deleted = await handlers.delete(request("DELETE"), id);

    expect(deleted.status).toBe(204);
    expect(server.events(calendarUrl)).toEqual([changed]);
    expect((await stored(id)).calendarHref).toBeNull();
    expect((await stored(id)).deletedAt).toEqual(NOW);
  });
});
