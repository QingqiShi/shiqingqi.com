import { t } from "@tuja/i18n";
import { useToast } from "@tuja/ui/components/toast-provider";
import { assistantFetch } from "../http/assistant-fetch.ts";
import type { ChecklistItem } from "../report/own-todo.ts";
import { reorder } from "../report/reorder.ts";
import { patchChecklist, type TodoRows } from "./patch-row.ts";
import type { TodoStore } from "./todo-store-provider.tsx";
import type { RunTodoOp } from "./use-optimistic-todos.ts";

function checklistItemPath(todoId: string, itemId?: string) {
  const checklist = `/api/todos/${todoId}/checklist`;
  return itemId === undefined ? checklist : `${checklist}/${itemId}`;
}

/** The delete of an item, and its undo, which puts the item back at the position that the server reports. */
function checklistItemRemoval(todoId: string, item: ChecklistItem) {
  let position: number | null = null;
  return {
    send: async () => {
      const response = await assistantFetch(
        checklistItemPath(todoId, item.id),
        {
          method: "DELETE",
        },
      );
      const body = (await response.json()) as { position: number };
      position = body.position;
    },
    undo: () =>
      position === null
        ? Promise.resolve()
        : assistantFetch(checklistItemPath(todoId), {
            method: "POST",
            body: JSON.stringify({ ...item, position }),
          }),
  };
}

export function useTodoChecklistItemActions({
  rows,
  run,
}: {
  rows: TodoRows;
  run: RunTodoOp;
}): Pick<
  TodoStore,
  | "addChecklistItem"
  | "changeChecklistItem"
  | "removeChecklistItem"
  | "reorderChecklistItems"
> {
  const showToast = useToast();
  const copy = {
    undo: t({ en: "Undo", zh: "撤销" }),
    itemDeleted: t({ en: "Item deleted", zh: "已删除这一项" }),
  };

  return {
    addChecklistItem: (todoId, text) => {
      const item = { id: crypto.randomUUID(), text, done: false };
      run(
        patchChecklist(todoId, (items) =>
          items.some((entry) => entry.id === item.id)
            ? items
            : [...items, item],
        ),
        () =>
          assistantFetch(checklistItemPath(todoId), {
            method: "POST",
            body: JSON.stringify({ id: item.id, text }),
          }),
      );
    },
    changeChecklistItem: (todoId, itemId, change) => {
      run(
        patchChecklist(todoId, (items) =>
          items.map((item) =>
            item.id === itemId ? { ...item, ...change } : item,
          ),
        ),
        () =>
          assistantFetch(checklistItemPath(todoId, itemId), {
            method: "PATCH",
            body: JSON.stringify(change),
          }),
      );
    },
    removeChecklistItem: (todoId, itemId) => {
      const items = rows.find((row) => row.id === todoId)?.checklist ?? [];
      const index = items.findIndex((item) => item.id === itemId);
      if (index === -1) return;
      const removal = checklistItemRemoval(todoId, items[index]);
      run(
        patchChecklist(todoId, (list) =>
          list.filter((item) => item.id !== itemId),
        ),
        removal.send,
      );
      showToast({
        message: copy.itemDeleted,
        action: {
          label: copy.undo,
          onAction: () => {
            run(
              patchChecklist(todoId, (list) =>
                list.some((item) => item.id === itemId)
                  ? list
                  : list.toSpliced(index, 0, items[index]),
              ),
              removal.undo,
            );
          },
        },
      });
    },
    reorderChecklistItems: (todoId, ids) => {
      run(
        patchChecklist(todoId, (items) => reorder(items, ids)),
        () =>
          assistantFetch(checklistItemPath(todoId, "order"), {
            method: "PUT",
            body: JSON.stringify({ ids }),
          }),
      );
    },
  };
}
