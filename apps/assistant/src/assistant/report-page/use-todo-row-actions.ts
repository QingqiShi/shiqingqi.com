import { t } from "@tuja/i18n";
import { useToast } from "@tuja/ui/components/toast-provider";
import { assistantFetch } from "../http/assistant-fetch.ts";
import type {
  EarlierWaiting,
  WaitingChange,
} from "../report/change-waiting.ts";
import { datesInOrder } from "../report/dates-in-order.ts";
import { reorder } from "../report/reorder.ts";
import type { UserTodoChange } from "../report/user-todos.ts";
import { closeRow, reopenRow } from "./close-row.ts";
import { viewOfTodo } from "./group-open-todos.ts";
import {
  patchRow,
  withWaiting,
  type TodoOp,
  type TodoRows,
} from "./patch-row.ts";
import type { TodoItemData } from "./to-todo-item-data.ts";
import type {
  ShowDeleted,
  TodoEdit,
  TodoStore,
  WordedToast,
} from "./todo-store-provider.tsx";
import type { RunTodoOp } from "./use-optimistic-todos.ts";
import type { ReleaseTimeBlocks } from "./use-todo-time-block-actions.ts";

/** Clears the start date when the edit sets a due date before it. */
function withStartInOrder(row: TodoItemData | undefined, edit: TodoEdit) {
  return row &&
    edit.dueDate &&
    edit.startDate === undefined &&
    !datesInOrder({ startDate: row.startDate, dueDate: edit.dueDate })
    ? { ...edit, startDate: null }
    : edit;
}

/** A change of a wait, and its undo, which restores the earlier wait that the server reports. When the server denied the change, there is nothing to undo. */
function waitingMove(id: string, change: WaitingChange) {
  const send = (body: object) =>
    assistantFetch(`/api/todos/${id}/waiting`, {
      method: "PUT",
      body: JSON.stringify(body),
    });
  let earlier: EarlierWaiting | null = null;
  return {
    send: async () => {
      const response = await send(change);
      const body = (await response.json()) as { earlier: EarlierWaiting };
      earlier = body.earlier;
    },
    undo: () => (earlier ? send({ restore: earlier }) : Promise.resolve()),
  };
}

export function useTodoRowActions({
  rows,
  run,
  today,
  timeBlockRelease,
  showDeleted,
}: {
  rows: TodoRows;
  run: RunTodoOp;
  today: string;
  timeBlockRelease: ReleaseTimeBlocks;
  showDeleted: ShowDeleted;
}): Pick<
  TodoStore,
  "add" | "edit" | "setDone" | "remove" | "setWaiting" | "reorder"
> {
  const showToast = useToast();
  const copy = {
    undo: t({ en: "Undo", zh: "撤销" }),
    done: t({ en: "Done", zh: "已完成" }),
    reopenedToday: t({
      en: "Reopened. It is in Today now",
      zh: "已重新打开，它现在在“今天”里",
    }),
    reopenedUpcoming: t({
      en: "Reopened. It is in Upcoming now",
      zh: "已重新打开，它现在在“接下来”里",
    }),
    savedToday: t({
      en: "Saved. It is in Today now",
      zh: "已保存，它现在在“今天”里",
    }),
    savedUpcoming: t({
      en: "Saved. It is in Upcoming now",
      zh: "已保存，它现在在“接下来”里",
    }),
    deleted: t({ en: "Deleted", zh: "已删除" }),
    waitingOn: t({ en: "Waiting on {who}", zh: "正在等待：{who}" }),
    waitingOnUpcoming: t({
      en: "Waiting on {who}. It is in Upcoming now",
      zh: "正在等待：{who}。它现在在“接下来”里",
    }),
    notWaiting: t({ en: "Not waiting any more", zh: "不再等待" }),
  };

  function sendTodoChange(
    id: string,
    op: TodoOp,
    change: UserTodoChange,
    onAnswer?: (response: Response) => Promise<void>,
    denialToast?: Parameters<RunTodoOp>[2],
  ) {
    run(
      op,
      async () => {
        const response = await assistantFetch(`/api/todos/${id}`, {
          method: "PATCH",
          body: JSON.stringify(change),
        });
        await onAnswer?.(response);
      },
      denialToast,
    );
  }

  function reopen(id: string) {
    sendTodoChange(id, reopenRow(id), { done: false });
  }

  /** Closes a to-do. `quiet` skips the toast, for an Undo, which has its own. */
  function close(
    id: string,
    row: TodoItemData | undefined,
    { quiet = false } = {},
  ) {
    const release = timeBlockRelease(row ? [row] : [], "close");
    const closedToast: WordedToast = {
      message: copy.done,
      action: {
        label: copy.undo,
        onAction: () => {
          reopen(id);
          release.addBack();
        },
      },
    };
    sendTodoChange(
      id,
      closeRow(id, new Date().toISOString()),
      { done: true },
      (response) => release.tell(response, closedToast),
      release.denialToast,
    );
    if (!quiet) showToast(closedToast);
  }

  return {
    add: ({ title, dueDate }) => {
      const id = crypto.randomUUID();
      const row: TodoItemData = {
        id,
        title,
        detail: null,
        dueDate,
        startDate: null,
        calendarTimeBlock: null,
        waitingOn: null,
        followUpDate: null,
        waitingNote: null,
        checklist: [],
        createdBy: "user",
        doneAt: null,
        doneReason: null,
        reAdded: false,
        openHref: null,
      };
      run(
        (list) =>
          list.some((entry) => entry.id === id) ? list : [...list, row],
        () =>
          assistantFetch("/api/todos", {
            method: "POST",
            body: JSON.stringify({ id, title, dueDate }),
          }),
      );
      return id;
    },
    edit: (id, edit, { quiet = false } = {}) => {
      const row = rows.find((entry) => entry.id === id);
      const change = withStartInOrder(row, edit);
      sendTodoChange(id, patchRow(id, change), change);
      if (!row || quiet) return;
      const was = viewOfTodo(row, today);
      const now = viewOfTodo({ ...row, ...change }, today);
      if (was === now) return;
      const before: TodoEdit = {
        ...(change.title === undefined ? {} : { title: row.title }),
        ...(change.detail === undefined ? {} : { detail: row.detail }),
        ...(change.dueDate === undefined ? {} : { dueDate: row.dueDate }),
        ...(change.startDate === undefined ? {} : { startDate: row.startDate }),
      };
      showToast({
        message: now === "upcoming" ? copy.savedUpcoming : copy.savedToday,
        action: {
          label: copy.undo,
          onAction: () => {
            sendTodoChange(id, patchRow(id, before), before);
          },
        },
      });
    },
    setDone: (id, done) => {
      const row = rows.find((entry) => entry.id === id);
      if (done) {
        close(id, row);
        return;
      }
      reopen(id);
      showToast({
        message:
          row && viewOfTodo(row, today) === "upcoming"
            ? copy.reopenedUpcoming
            : copy.reopenedToday,
        action: {
          label: copy.undo,
          onAction: () => {
            close(id, row, { quiet: true });
          },
        },
      });
    },
    remove: (id) => {
      const row = rows.find((entry) => entry.id === id);
      if (!row) return;
      const index = rows.indexOf(row);
      const release = timeBlockRelease([row], "delete");
      const deletedToast = showDeleted([row], copy.deleted, () => {
        run(
          (list) =>
            list.some((entry) => entry.id === id)
              ? list
              : list.toSpliced(index, 0, row),
          () => assistantFetch(`/api/todos/${id}/restore`, { method: "POST" }),
        );
        release.addBack();
      });
      run(
        (list) => list.filter((entry) => entry.id !== id),
        async () => {
          const response = await assistantFetch(`/api/todos/${id}`, {
            method: "DELETE",
          });
          await release.tell(response, deletedToast);
        },
        release.denialToast,
      );
    },
    setWaiting: (id, change) => {
      const row = rows.find((entry) => entry.id === id);
      if (!row) return;
      const move = waitingMove(id, change);
      run(withWaiting(id, change), move.send);
      if (row.waitingOn === change.waitingOn) return;
      const moved =
        viewOfTodo(row, today) === "today" &&
        viewOfTodo({ ...row, ...change }, today) === "upcoming";
      showToast({
        message:
          change.waitingOn === null
            ? copy.notWaiting
            : (moved ? copy.waitingOnUpcoming : copy.waitingOn).replace(
                "{who}",
                change.waitingOn,
              ),
        action: {
          label: copy.undo,
          onAction: () => {
            run(
              patchRow(id, {
                waitingOn: row.waitingOn,
                followUpDate: row.followUpDate,
                waitingNote: row.waitingNote,
              }),
              move.undo,
            );
          },
        },
      });
    },
    reorder: (ids) => {
      run(
        (list) => reorder(list, ids),
        () =>
          assistantFetch("/api/todos/order", {
            method: "PUT",
            body: JSON.stringify({ ids }),
          }),
      );
    },
  };
}
