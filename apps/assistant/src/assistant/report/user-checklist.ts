import { and, eq, exists, inArray, sql } from "drizzle-orm";
import { todoChecklistItems, todos } from "#src/assistant/db/schema.ts";
import type { UserScope } from "#src/assistant/db/types.ts";
import { ownTodo } from "./own-todo.ts";
import { placesInOrder } from "./reorder.ts";
import type { TodoDenied } from "./user-todos.ts";

interface NewChecklistItem {
  /** Made by the page, so that it can show the item and change it before the item is stored. */
  id: string;
  text: string;
  done: boolean;
  /** Its place when an undo brings it back. A new item goes last. */
  position?: number;
}

/** The checklist items of one of the user's to-dos that is not deleted. */
function itemsOf(scope: UserScope, todoId: string) {
  return and(
    eq(todoChecklistItems.userId, scope.userId),
    eq(todoChecklistItems.todoId, todoId),
    exists(
      scope.db
        .select({ id: todos.id })
        .from(todos)
        .where(and(ownTodo(scope), eq(todos.id, todoId))),
    ),
  );
}

function ownItem(scope: UserScope, todoId: string, itemId: string) {
  return and(itemsOf(scope, todoId), eq(todoChecklistItems.id, itemId));
}

async function addChecklistItem(
  scope: UserScope,
  todoId: string,
  item: NewChecklistItem,
): Promise<TodoDenied | null> {
  return scope.db.transaction(async (tx) => {
    const todo = await tx
      .select({ id: todos.id })
      .from(todos)
      .where(and(ownTodo(scope), eq(todos.id, todoId)))
      .for("update");
    if (todo.length === 0) return "not-found";
    const added = await tx
      .insert(todoChecklistItems)
      .values({ ...item, userId: scope.userId, todoId })
      .onConflictDoNothing({
        target: [todoChecklistItems.todoId, todoChecklistItems.id],
      })
      .returning({ id: todoChecklistItems.id });
    return added.length > 0 ? null : "id-taken";
  });
}

/** Ticks an item or changes its text. False when the user has no such item. */
async function changeChecklistItem(
  scope: UserScope,
  todoId: string,
  itemId: string,
  change: { text?: string; done?: boolean },
): Promise<boolean> {
  const changed = await scope.db
    .update(todoChecklistItems)
    .set(change)
    .where(ownItem(scope, todoId, itemId))
    .returning({ id: todoChecklistItems.id });
  return changed.length > 0;
}

/** Removes an item and gives back its place, for an undo. Null when the user has no such item. */
async function deleteChecklistItem(
  scope: UserScope,
  todoId: string,
  itemId: string,
): Promise<number | null> {
  const deleted = await scope.db
    .delete(todoChecklistItems)
    .where(ownItem(scope, todoId, itemId))
    .returning({ position: todoChecklistItems.position });
  return deleted.at(0)?.position ?? null;
}

/**
 * Puts the listed items in the order of `ids`, in the positions that they hold
 * now. An item that is gone is ignored.
 */
async function reorderChecklistItems(
  scope: UserScope,
  todoId: string,
  ids: readonly string[],
): Promise<void> {
  const listed = and(
    itemsOf(scope, todoId),
    inArray(todoChecklistItems.id, [...ids]),
  );
  await scope.db.transaction(async (tx) => {
    const rows = await tx
      .select({
        id: todoChecklistItems.id,
        position: todoChecklistItems.position,
      })
      .from(todoChecklistItems)
      .where(listed)
      .for("update");
    if (rows.length < 2) return;
    const places = placesInOrder(rows, ids).map(
      ({ id, position }) => sql`(${id}::uuid, ${position}::integer)`,
    );
    await tx
      .update(todoChecklistItems)
      .set({ position: sql`placed.position` })
      .from(sql`(values ${sql.join(places, sql`, `)}) as placed(id, position)`)
      .where(
        and(itemsOf(scope, todoId), sql`${todoChecklistItems.id} = placed.id`),
      );
  });
}

/** What the user can write in the checklist of a to-do. Each takes the user from the session. */
export const userChecklist = {
  add: addChecklistItem,
  change: changeChecklistItem,
  delete: deleteChecklistItem,
  reorder: reorderChecklistItems,
};
