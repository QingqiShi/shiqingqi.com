import { waitsAfter } from "../report/dates-in-order.ts";

export type TodoBoardView = "today" | "upcoming";

export type TodoGroupKey =
  "overdue" | "today" | "upcoming" | "waiting" | "no-date";

const VIEW_GROUPS: Record<TodoBoardView, readonly TodoGroupKey[]> = {
  today: ["overdue", "today"],
  upcoming: ["upcoming", "waiting", "no-date"],
};

interface TodoDates {
  dueDate: string | null;
  startDate: string | null;
  waitingOn?: string | null;
  followUpDate?: string | null;
}

export function groupOf(todo: TodoDates, today: string): TodoGroupKey {
  const { dueDate, startDate, waitingOn } = todo;
  if (waitsAfter(todo, today)) return "waiting";
  if (dueDate !== null && dueDate < today) return "overdue";
  if (dueDate === today || waitingOn) return "today";
  if (startDate !== null && startDate <= today) return "today";
  return dueDate === null && startDate === null ? "no-date" : "upcoming";
}

/** The view that shows an open to-do. */
export function viewOfTodo(todo: TodoDates, today: string): TodoBoardView {
  return VIEW_GROUPS.today.includes(groupOf(todo, today))
    ? "today"
    : "upcoming";
}

/** The date an `upcoming` to-do sorts and groups by: its start date, else its due date. */
function nextDate(todo: TodoDates) {
  return todo.startDate ?? todo.dueDate ?? "";
}

/**
 * Splits the open to-dos into the groups of each view and drops empty groups.
 * Today holds to-dos that are overdue, due today or started by today, and
 * waiting to-dos whose follow-up date has come. Upcoming holds the rest, and a
 * to-do that is still waiting goes to its own group there, whatever its dates.
 * Only the `upcoming` group sorts, by date. To-dos with the same date keep their
 * order.
 */
export function groupOpenTodos<T extends TodoDates>(
  todos: readonly T[],
  today: string,
) {
  const groupsOf = (view: TodoBoardView) =>
    VIEW_GROUPS[view]
      .map((key) => {
        const inGroup = todos.filter((todo) => groupOf(todo, today) === key);
        return {
          key,
          todos:
            key === "upcoming"
              ? inGroup.toSorted((a, b) =>
                  nextDate(a).localeCompare(nextDate(b)),
                )
              : inGroup,
        };
      })
      .filter((group) => group.todos.length > 0);
  return { today: groupsOf("today"), upcoming: groupsOf("upcoming") };
}

/**
 * Splits a group into the runs in which the user can reorder to-dos by hand.
 * The `upcoming` group has one run per date, and every other group is one run.
 */
export function orderRuns<T extends TodoDates>(group: {
  key: TodoGroupKey;
  todos: readonly T[];
}): { key: string; todos: readonly T[] }[] {
  if (group.key !== "upcoming") return [group];
  return [...Map.groupBy(group.todos, nextDate)].map(([key, todos]) => ({
    key,
    todos,
  }));
}
