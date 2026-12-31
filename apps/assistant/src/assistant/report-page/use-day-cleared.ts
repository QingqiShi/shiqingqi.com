import { useState } from "react";
import { isOpen, type TodoItemData } from "./to-todo-item-data.ts";

type Row = Pick<TodoItemData, "id" | "doneAt">;

/** Whether the user closed the last of today's to-dos: today is empty now, and one of its earlier to-dos is done. */
export function hasClearedToday(
  earlier: readonly Row[],
  now: readonly Row[],
  rows: readonly Row[],
) {
  if (earlier.length === 0 || now.length > 0) return false;
  const ids = new Set(earlier.map(({ id }) => id));
  return rows.some((row) => ids.has(row.id) && !isOpen(row));
}

/** Whether the user closed the last of today's to-dos while this page was open, and nothing new has come to today since. */
export function useDayCleared(today: readonly Row[], rows: readonly Row[]) {
  const [seen, setSeen] = useState(today);
  const [isCleared, setIsCleared] = useState(false);
  const isSame =
    seen.length === today.length &&
    seen.every(({ id }, index) => id === today[index].id);
  if (!isSame) {
    setSeen(today);
    setIsCleared(hasClearedToday(seen, today, rows));
  }
  return isCleared;
}
