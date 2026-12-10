import type { TodoOp } from "./patch-row.ts";
import { timeBlockIsAhead } from "./to-todo-item-data.ts";

export function closeRow(id: string, doneAt: string): TodoOp {
  return (rows) =>
    rows.map((row) =>
      row.id === id
        ? {
            ...row,
            doneAt,
            calendarTimeBlock: timeBlockIsAhead(
              row.calendarTimeBlock,
              Date.parse(doneAt),
            )
              ? null
              : row.calendarTimeBlock,
          }
        : row,
    );
}

export function reopenRow(id: string): TodoOp {
  return (rows) =>
    rows.map((row) =>
      row.id === id ? { ...row, doneAt: null, doneReason: null } : row,
    );
}
