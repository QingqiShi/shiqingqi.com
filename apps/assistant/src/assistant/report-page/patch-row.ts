import type { WaitingChange } from "../report/change-waiting.ts";
import type { ChecklistItem } from "../report/own-todo.ts";
import type { TodoItemData } from "./to-todo-item-data.ts";

export type TodoRows = readonly TodoItemData[];

/** One change to the rows. The page runs it again on newer rows from the server, so it must not depend on the rows it first ran on. */
export type TodoOp = (rows: TodoRows) => TodoRows;

export function patchRow(id: string, patch: Partial<TodoItemData>): TodoOp {
  return (rows) =>
    rows.map((row) => (row.id === id ? { ...row, ...patch } : row));
}

export function patchChecklist(
  todoId: string,
  change: (items: readonly ChecklistItem[]) => readonly ChecklistItem[],
): TodoOp {
  return (rows) =>
    rows.map((row) =>
      row.id === todoId ? { ...row, checklist: change(row.checklist) } : row,
    );
}

export function withDueDates(
  changes: readonly (Pick<TodoItemData, "id" | "dueDate"> &
    Partial<Pick<TodoItemData, "startDate">>)[],
): TodoOp {
  const dates = new Map(
    changes.map(({ id, dueDate, startDate }) => [
      id,
      startDate === undefined ? { dueDate } : { dueDate, startDate },
    ]),
  );
  return (rows) => rows.map((row) => ({ ...row, ...dates.get(row.id) }));
}

/** A change of the wait, as the server writes it. The report agent's waiting note stays only when the wait is on the same person or thing as before. */
export function withWaiting(id: string, change: WaitingChange): TodoOp {
  return (rows) =>
    rows.map((row) =>
      row.id === id
        ? {
            ...row,
            ...change,
            waitingNote:
              row.waitingOn === change.waitingOn ? row.waitingNote : null,
          }
        : row,
    );
}

export function inOrder(ops: readonly TodoOp[]): TodoOp {
  return (rows) => ops.reduce((list, op) => op(list), rows);
}
