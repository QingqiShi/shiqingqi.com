import { z } from "zod";
import type { CalendarDeps } from "#src/assistant/agent/calendar/run-calendars.ts";
import type { AssistantSession } from "#src/assistant/auth/types.ts";
import type { UserScope } from "#src/assistant/db/types.ts";
import {
  assistantJson,
  assistantNoContent,
} from "#src/assistant/http/assistant-json.ts";
import {
  guardRequest,
  type RequestGuardDependencies,
} from "#src/assistant/http/guard-request.ts";
import type { CloseFailure } from "./close-todos.ts";
import { datesInOrder } from "./dates-in-order.ts";
import {
  todoCalendarTimeBlocks,
  type TimeBlockDenied,
} from "./todo-calendar-time-blocks.ts";
import { todoLimits } from "./todo-limits.ts";
import { userChecklist } from "./user-checklist.ts";
import { userTodos, type TodoDenied } from "./user-todos.ts";

const title = z.string().trim().min(1).max(todoLimits.titleChars);
const detail = z
  .string()
  .trim()
  .max(todoLimits.detailChars)
  .transform((text) => text || null);
const localDate = z.iso.date();
const instant = z.iso.datetime({ offset: true });

const addBody = z
  .strictObject({
    id: z.uuid(),
    title,
    detail: detail.nullable().default(null),
    dueDate: localDate.nullable().default(null),
    startDate: localDate.nullable().default(null),
  })
  .refine(datesInOrder);
const changeBody = z
  .strictObject({
    done: z.boolean().optional(),
    title: title.optional(),
    detail: detail.nullable().optional(),
    dueDate: localDate.nullable().optional(),
    startDate: localDate.nullable().optional(),
  })
  .refine((body) => Object.keys(body).length > 0);
const waitingOn = z.string().trim().min(1).max(todoLimits.waitingOnChars);
const followUpDate = localDate.nullable();
const waitingBody = z.union([
  z
    .strictObject({ waitingOn: waitingOn.nullable(), followUpDate })
    .refine((body) => body.waitingOn !== null || body.followUpDate === null),
  z.strictObject({
    restore: z
      .strictObject({
        waitingOn: waitingOn.nullable(),
        followUpDate,
        waitingSince: instant.nullable(),
        waitingNote: z.string().nullable(),
        userSet: z.strictObject({
          waitingOn: z.boolean(),
          followUpDate: z.boolean(),
        }),
      })
      .refine(
        (body) =>
          (body.waitingOn === null) === (body.waitingSince === null) &&
          (body.waitingOn !== null || body.followUpDate === null),
      ),
  }),
]);
const dueDatesBody = z.strictObject({
  changes: z
    .array(
      z.strictObject({
        id: z.uuid(),
        dueDate: localDate.nullable(),
        userSet: z.boolean(),
        start: z
          .strictObject({
            date: localDate.nullable(),
            userSet: z.boolean(),
          })
          .optional(),
      }),
    )
    .min(1)
    .max(todoLimits.bulkTodos),
});
const bulkIds = z
  .array(z.uuid())
  .min(1)
  .max(todoLimits.bulkTodos)
  .refine((ids) => new Set(ids).size === ids.length);
const bulkBody = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("done"),
    ids: bulkIds,
  }),
  z.strictObject({ action: z.literal("reopen"), ids: bulkIds }),
  z.strictObject({ action: z.literal("delete"), ids: bulkIds }),
  z.strictObject({ action: z.literal("restore"), ids: bulkIds }),
  z.strictObject({
    action: z.literal("reject"),
    ids: bulkIds,
    note: z
      .string()
      .trim()
      .max(todoLimits.rejectionNoteChars)
      .transform((text) => text || null),
  }),
]);
const orderBody = z.strictObject({
  ids: z
    .array(z.uuid())
    .min(2)
    .max(todoLimits.orderedTodos)
    .refine((ids) => new Set(ids).size === ids.length),
});
const itemText = z.string().trim().min(1).max(todoLimits.checklistItemChars);
const addChecklistItemBody = z.strictObject({
  id: z.uuid(),
  text: itemText,
  done: z.boolean().default(false),
  position: z.int32().positive().optional(),
});
const changeChecklistItemBody = z
  .strictObject({ text: itemText.optional(), done: z.boolean().optional() })
  .refine((body) => Object.keys(body).length > 0);

const timeBlockTime = z
  .strictObject({ start: instant, end: instant })
  .refine(
    ({ start, end }) =>
      Date.parse(end) > Date.parse(start) &&
      Date.parse(end) - Date.parse(start) <= todoLimits.timeBlockMs,
  );
const addTimeBlockBody = z.strictObject({
  name: z.uuid(),
  time: timeBlockTime,
});

function timesOf({ start, end }: { start: string; end: string }) {
  return { start: new Date(start), end: new Date(end) };
}

const invalidBody = () =>
  assistantJson({ error: "invalid-body" }, { status: 400 });
const notFound = () => assistantJson({ error: "not-found" }, { status: 404 });
const saved = (found: boolean) => (found ? assistantNoContent() : notFound());
const denied = (denial: TodoDenied | CloseFailure) => {
  if (denial === "not-found") return notFound();
  return assistantJson(
    { error: denial },
    { status: denial === "calendar-unreachable" ? 502 : 409 },
  );
};

/** The answer to a close or a delete. It lists the to-dos whose calendar events were deleted, so that an undo can restore them. */
const closedAnswer = (
  freed: readonly string[],
  body: Record<string, unknown> = {},
) =>
  freed.length === 0 && Object.keys(body).length === 0
    ? assistantNoContent()
    : assistantJson(freed.length === 0 ? body : { ...body, freed });

const deniedTimeBlock = (denial: TimeBlockDenied) => {
  if (denial === "not-found") return notFound();
  return assistantJson(
    { error: denial },
    { status: denial === "calendar-unreachable" ? 502 : 409 },
  );
};
const timeBlockSaved = (denial: TimeBlockDenied | null) =>
  denial ? deniedTimeBlock(denial) : assistantNoContent();

const isTodoId = (todoId: string) => z.uuid().safeParse(todoId).success;

async function readBody<Schema extends z.ZodType>(
  request: Request,
  schema: Schema,
) {
  return schema.safeParse(await request.json().catch(() => null));
}

export function makeTodoHandlers(
  deps: RequestGuardDependencies & {
    /** The scope of the user of the session. */
    userScope: (session: AssistantSession) => UserScope;
    getCalendarDeps: () => CalendarDeps | null;
    now: () => Date;
  },
) {
  async function withSession(
    request: Request,
    handle: (scope: UserScope, now: Date) => Promise<Response>,
  ): Promise<Response> {
    const session = await guardRequest(deps, request, { write: true });
    if (session instanceof Response) return session;
    return handle(deps.userScope(session), deps.now());
  }

  /** A request that names a to-do and sends nothing else. */
  const onTodo =
    (
      write: (scope: UserScope, todoId: string, now: Date) => Promise<boolean>,
    ) =>
    (request: Request, todoId: string) =>
      withSession(request, async (scope, now) =>
        isTodoId(todoId) ? saved(await write(scope, todoId, now)) : notFound(),
      );

  return {
    add: (request: Request) =>
      withSession(request, async (scope, now) => {
        const body = await readBody(request, addBody);
        if (!body.success) return invalidBody();
        return (await userTodos.add(scope, body.data, now))
          ? assistantJson({ id: body.data.id }, { status: 201 })
          : assistantJson({ error: "id-taken" }, { status: 409 });
      }),

    /** Ticks a to-do off or opens it again, and changes its fields. */
    update: (request: Request, todoId: string) =>
      withSession(request, async (scope, now) => {
        const body = await readBody(request, changeBody);
        if (!body.success) return invalidBody();
        if (!isTodoId(todoId)) return notFound();
        const changed = await userTodos.change(
          scope,
          deps.getCalendarDeps(),
          todoId,
          body.data,
          now,
        );
        return typeof changed === "string"
          ? denied(changed)
          : closedAnswer(changed.freed);
      }),

    /** Makes a to-do wait, changes its wait or ends it, and answers with the earlier state. With `restore`, it puts that earlier state back. */
    changeWaiting: (request: Request, todoId: string) =>
      withSession(request, async (scope, now) => {
        const body = await readBody(request, waitingBody);
        if (!body.success) return invalidBody();
        if (!isTodoId(todoId)) return notFound();
        if ("restore" in body.data) {
          return saved(
            await userTodos.restoreWaiting(
              scope,
              todoId,
              body.data.restore,
              now,
            ),
          );
        }
        const earlier = await userTodos.changeWaiting(
          scope,
          todoId,
          body.data,
          now,
        );
        return earlier ? assistantJson({ earlier }) : notFound();
      }),

    delete: (request: Request, todoId: string) =>
      withSession(request, async (scope, now) => {
        if (!isTodoId(todoId)) return notFound();
        const deleted = await userTodos.delete(
          scope,
          deps.getCalendarDeps(),
          todoId,
          now,
        );
        if (deleted === false) return notFound();
        return typeof deleted === "string"
          ? denied(deleted)
          : closedAnswer(deleted.freed);
      }),

    restore: onTodo(userTodos.restore),

    removeRejection: onTodo(userTodos.removeRejection),

    /** Sets the due dates of many to-dos, all or none, and answers with the earlier dates. */
    changeDueDates: (request: Request) =>
      withSession(request, async (scope, now) => {
        const body = await readBody(request, dueDatesBody);
        if (!body.success) return invalidBody();
        const earlier = await userTodos.changeDueDates(
          scope,
          body.data.changes,
          now,
        );
        return typeof earlier === "string"
          ? denied(earlier)
          : assistantJson({ earlier });
      }),

    /** Applies one action to many to-dos in one transaction: closes them, deletes them, undoes either, or rejects them as added by the report in error. */
    bulk: (request: Request) =>
      withSession(request, async (scope, now) => {
        const body = await readBody(request, bulkBody);
        if (!body.success) return invalidBody();
        const { data } = body;
        switch (data.action) {
          case "done": {
            const closed = await userTodos.closeMany(
              scope,
              deps.getCalendarDeps(),
              data.ids,
              now,
            );
            if (closed === false) return notFound();
            return typeof closed === "string"
              ? denied(closed)
              : closedAnswer(closed.freed, { closed: closed.closed });
          }
          case "reopen":
            return saved(await userTodos.reopenMany(scope, data.ids, now));
          case "delete": {
            const deleted = await userTodos.deleteMany(
              scope,
              deps.getCalendarDeps(),
              data.ids,
              now,
            );
            if (deleted === false) return notFound();
            return typeof deleted === "string"
              ? denied(deleted)
              : closedAnswer(deleted.freed);
          }
          case "restore":
            return saved(await userTodos.restoreMany(scope, data.ids, now));
          case "reject":
            return saved(
              await userTodos.rejectMany(scope, data.ids, data.note, now),
            );
        }
      }),

    /** Puts to-dos in the order of the request. Other to-dos keep their places. */
    reorder: (request: Request) =>
      withSession(request, async (scope, now) => {
        const body = await readBody(request, orderBody);
        if (!body.success) return invalidBody();
        await userTodos.reorder(scope, body.data.ids, now);
        return assistantNoContent();
      }),

    /** Adds a time block for a to-do to the default calendar. */
    addTimeBlock: (request: Request, todoId: string) =>
      withSession(request, async (scope, now) => {
        const body = await readBody(request, addTimeBlockBody);
        if (!body.success) return invalidBody();
        if (!isTodoId(todoId)) return notFound();
        const added = await todoCalendarTimeBlocks.add(
          scope,
          deps.getCalendarDeps(),
          todoId,
          { name: body.data.name, ...timesOf(body.data.time) },
          now,
        );
        return typeof added === "string"
          ? deniedTimeBlock(added)
          : assistantJson(added, { status: 201 });
      }),

    /** Moves the time that a to-do holds on the calendar. */
    moveTimeBlock: (request: Request, todoId: string) =>
      withSession(request, async (scope, now) => {
        const body = await readBody(request, timeBlockTime);
        if (!body.success) return invalidBody();
        if (!isTodoId(todoId)) return notFound();
        return timeBlockSaved(
          await todoCalendarTimeBlocks.move(
            scope,
            deps.getCalendarDeps(),
            todoId,
            timesOf(body.data),
            now,
          ),
        );
      }),

    /** Removes the time that a to-do holds from the calendar. */
    removeTimeBlock: (request: Request, todoId: string) =>
      withSession(request, async (scope) => {
        if (!isTodoId(todoId)) return notFound();
        return timeBlockSaved(
          await todoCalendarTimeBlocks.remove(
            scope,
            deps.getCalendarDeps(),
            todoId,
          ),
        );
      }),

    /** Keeps the event as the calendar holds it now, after a write found that the event changed. */
    adoptTimeBlock: (request: Request, todoId: string) =>
      withSession(request, async (scope, now) => {
        if (!isTodoId(todoId)) return notFound();
        return timeBlockSaved(
          await todoCalendarTimeBlocks.adopt(
            scope,
            deps.getCalendarDeps(),
            todoId,
            now,
          ),
        );
      }),

    /** Adds an item to a to-do's checklist, or brings back one that was deleted. */
    addChecklistItem: (request: Request, todoId: string) =>
      withSession(request, async (scope) => {
        const body = await readBody(request, addChecklistItemBody);
        if (!body.success) return invalidBody();
        if (!isTodoId(todoId)) return notFound();
        const denial = await userChecklist.add(scope, todoId, body.data);
        return denial
          ? denied(denial)
          : assistantJson({ id: body.data.id }, { status: 201 });
      }),

    /** Ticks an item of a checklist, or changes its text. */
    changeChecklistItem: (request: Request, todoId: string, itemId: string) =>
      withSession(request, async (scope) => {
        const body = await readBody(request, changeChecklistItemBody);
        if (!body.success) return invalidBody();
        if (!isTodoId(todoId) || !isTodoId(itemId)) return notFound();
        return saved(
          await userChecklist.change(scope, todoId, itemId, body.data),
        );
      }),

    /** Deletes an item of a checklist, and answers with its place, for an undo. */
    deleteChecklistItem: (request: Request, todoId: string, itemId: string) =>
      withSession(request, async (scope) => {
        if (!isTodoId(todoId) || !isTodoId(itemId)) return notFound();
        const position = await userChecklist.delete(scope, todoId, itemId);
        return position === null ? notFound() : assistantJson({ position });
      }),

    /** Puts the items of a checklist in the order of the request. */
    reorderChecklistItems: (request: Request, todoId: string) =>
      withSession(request, async (scope) => {
        const body = await readBody(request, orderBody);
        if (!body.success) return invalidBody();
        if (!isTodoId(todoId)) return notFound();
        await userChecklist.reorder(scope, todoId, body.data.ids);
        return assistantNoContent();
      }),
  };
}
