import type { TodoCreator } from "#src/assistant/db/schema.ts";
import type { ChecklistItem } from "../report/own-todo.ts";
import type { TodoView } from "../report/read-report.ts";

/** The ISO start and end times of the event that a to-do holds on the calendar. */
export interface CalendarTimeBlock {
  start: string;
  end: string;
}

/** What the page knows of a to-do. A change shows here at once, before the server confirms it. */
export interface TodoItemData {
  id: string;
  title: string;
  detail: string | null;
  dueDate: string | null;
  startDate: string | null;
  calendarTimeBlock: CalendarTimeBlock | null;
  /** Who or what it waits on. */
  waitingOn: string | null;
  followUpDate: string | null;
  /** Why the report agent made it wait or ended the wait. */
  waitingNote: string | null;
  checklist: readonly ChecklistItem[];
  createdBy: TodoCreator;
  /** ISO time; null while open. */
  doneAt: string | null;
  doneReason: string | null;
  reAdded: boolean;
  openHref: string | null;
}

export function isOpen(row: Pick<TodoItemData, "doneAt">) {
  return row.doneAt === null;
}

/** Whether the time block starts after `after`, a time in milliseconds. */
export function timeBlockIsAhead(
  timeBlock: CalendarTimeBlock | null,
  after: number,
) {
  return timeBlock !== null && Date.parse(timeBlock.start) > after;
}

/** What a row shows of a to-do. `openHref` is used when the to-do has none of its own. */
export function toTodoItemData(
  todo: TodoView,
  openHref: string | null = null,
): TodoItemData {
  return {
    id: todo.id,
    title: todo.title,
    detail: todo.detail,
    dueDate: todo.dueDate,
    startDate: todo.startDate,
    calendarTimeBlock: todo.calendarTimeBlock && {
      start: todo.calendarTimeBlock.start.toISOString(),
      end: todo.calendarTimeBlock.end.toISOString(),
    },
    waitingOn: todo.waitingOn,
    followUpDate: todo.followUpDate,
    waitingNote: todo.waitingNote,
    checklist: todo.checklist,
    createdBy: todo.createdBy,
    doneAt: todo.doneAt?.toISOString() ?? null,
    doneReason: todo.doneReason,
    reAdded: todo.reAdded,
    openHref: todo.openHref ?? openHref,
  };
}
