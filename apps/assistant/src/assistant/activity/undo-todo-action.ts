import { and, eq } from "drizzle-orm";
import {
  TODO_PLAIN_FIELDS,
  todoActionDetail,
  type TodoActionDetail,
  type TodoPlainField,
} from "#src/assistant/agent/todos/todo-action-detail.ts";
import {
  todoChecklistItems,
  todos,
  type TodoActionKind,
} from "#src/assistant/db/schema.ts";
import type { AssistantDb } from "#src/assistant/db/types.ts";
import { datesInOrder } from "#src/assistant/report/dates-in-order.ts";
import { todoSource } from "#src/assistant/report/own-todo.ts";

/** Why a change to a to-do was not undone. Nothing changed for it. */
export const TODO_UNDO_DENIED = [
  /** The to-do is deleted. */
  "todo-gone",
  /** The to-do changed since, and the undo would take that change away. */
  "todo-changed",
  /** The to-do is closed now. */
  "todo-closed",
] as const;
type TodoUndoDenied = (typeof TODO_UNDO_DENIED)[number];

type Scope = { tx: AssistantDb; userId: string; now: Date };
type Result = { denial: TodoUndoDenied } | { kept: TodoPlainField[] };

const UNDONE: Result = { kept: [] };

function selectRow({ tx, userId }: Scope, todoId: string) {
  return tx
    .select()
    .from(todos)
    .where(and(eq(todos.userId, userId), eq(todos.id, todoId)))
    .for("update")
    .then((rows) => rows.at(0));
}
type TodoRow = NonNullable<Awaited<ReturnType<typeof selectRow>>>;

function writeRow(
  { tx, userId, now }: Scope,
  todoId: string,
  values: Partial<typeof todos.$inferInsert>,
) {
  return tx
    .update(todos)
    .set({ ...values, updatedAt: now })
    .where(and(eq(todos.userId, userId), eq(todos.id, todoId)));
}

/** The columns of a wait as the action stored them. */
function storedWait(fields: TodoActionDetail["before"]) {
  return {
    waitingOn: fields.waitingOn ?? null,
    followUpDate: fields.followUpDate ?? null,
    waitingSince: fields.waitingSince ? new Date(fields.waitingSince) : null,
    waitingNote: fields.waitingNote ?? null,
  };
}

function sameWait(row: TodoRow, fields: TodoActionDetail["after"]) {
  return (
    row.waitingOn === (fields.waitingOn ?? null) &&
    row.followUpDate === (fields.followUpDate ?? null) &&
    (row.waitingSince?.toISOString() ?? null) === (fields.waitingSince ?? null)
  );
}

/**
 * Undoes an added to-do with a soft delete that sets `add_undone_at`, so that
 * the agent is not told the user deleted it. Denies `todo-changed` when the
 * user has made the to-do their own. Does nothing when the to-do is deleted
 * already, so that the delete stays the user's.
 */
async function undoAdd(scope: Scope, todoId: string): Promise<Result> {
  const row = await selectRow(scope, todoId);
  if (!row || row.deletedAt) return UNDONE;
  const steps = await scope.tx
    .select({ id: todoChecklistItems.id })
    .from(todoChecklistItems)
    .where(
      and(
        eq(todoChecklistItems.userId, scope.userId),
        eq(todoChecklistItems.todoId, todoId),
      ),
    )
    .limit(1);
  if (
    row.userEditedFields.length > 0 ||
    row.doneAt ||
    row.calendarAccountId ||
    steps.length > 0
  ) {
    return { denial: "todo-changed" };
  }
  await writeRow(scope, todoId, {
    deletedAt: scope.now,
    addUndoneAt: scope.now,
  });
  return UNDONE;
}

/**
 * Returns each field to what it was before the action, except a field that
 * changed after the action or that the user edited: that field stays, and the
 * other fields still go back. When the restored dates would be out of order,
 * both dates stay. The mail that the to-do opens goes back only when it is
 * still the one that the action set. Denies `todo-changed` when nothing goes
 * back.
 */
async function undoUpdate(
  scope: Scope,
  { todoId, before, after }: TodoActionDetail,
): Promise<Result> {
  const row = await selectRow(scope, todoId);
  if (!row || row.deletedAt) return { denial: "todo-gone" };
  if (row.doneAt) return { denial: "todo-closed" };
  const fields = TODO_PLAIN_FIELDS.filter((field) => field in after);
  const unchanged = fields.filter(
    (field) =>
      row[field] === after[field] && !row.userEditedFields.includes(field),
  );
  const restored = new Set<TodoPlainField>(unchanged);
  const values = Object.fromEntries(
    unchanged.map((field) => [field, before[field] ?? null]),
  );
  if (!datesInOrder({ ...row, ...values })) {
    restored.delete("dueDate");
    restored.delete("startDate");
    delete values.dueDate;
    delete values.startDate;
  }
  const rowSource = todoSource(row);
  const sourceGoesBack =
    after.source != null &&
    rowSource?.accountId === after.source.accountId &&
    rowSource.messageId === after.source.messageId;
  if (restored.size === 0 && !sourceGoesBack) {
    return { denial: "todo-changed" };
  }
  await writeRow(scope, todoId, {
    ...values,
    ...(sourceGoesBack
      ? {
          sourceAccountId: before.source?.accountId ?? null,
          sourceMessageId: before.source?.messageId ?? null,
        }
      : {}),
  });
  return { kept: fields.filter((field) => !restored.has(field)) };
}

/** A wait goes back as a whole, and only when nobody changed it after the action. */
async function undoWait(
  scope: Scope,
  { todoId, before, after }: TodoActionDetail,
): Promise<Result> {
  const row = await selectRow(scope, todoId);
  if (!row || row.deletedAt) return { denial: "todo-gone" };
  if (row.doneAt) return { denial: "todo-closed" };
  if (!sameWait(row, after)) return { denial: "todo-changed" };
  await writeRow(scope, todoId, storedWait(before));
  return UNDONE;
}

/**
 * Opens the to-do again, with the wait that the completion ended. When the
 * to-do was closed again later, that close is not the agent's, so it stays and
 * the undo is denied.
 */
async function undoCompletion(
  scope: Scope,
  { todoId, before, doneAt }: TodoActionDetail,
): Promise<Result> {
  const row = await selectRow(scope, todoId);
  if (!row || row.deletedAt) return { denial: "todo-gone" };
  if (!row.doneAt) return UNDONE;
  if (row.doneAt.toISOString() !== doneAt) return { denial: "todo-changed" };
  await writeRow(scope, todoId, {
    ...storedWait(before),
    doneAt: null,
    doneReason: null,
  });
  return UNDONE;
}

/**
 * Undoes one change that the report agent made to a to-do, in the caller's
 * transaction. Returns `kept`, the fields that stayed as they were, or
 * `denial`, why nothing changed.
 */
export function undoTodoAction(
  scope: Scope,
  kind: TodoActionKind,
  rawDetail: unknown,
): Promise<Result> {
  const detail = todoActionDetail.safeParse(rawDetail).data;
  if (!detail) return Promise.resolve({ denial: "todo-gone" });
  switch (kind) {
    case "add_todo":
      return undoAdd(scope, detail.todoId);
    case "update_todo":
      return undoUpdate(scope, detail);
    case "mark_waiting":
    case "reply_came":
      return undoWait(scope, detail);
    case "complete_todo":
      return undoCompletion(scope, detail);
  }
}
