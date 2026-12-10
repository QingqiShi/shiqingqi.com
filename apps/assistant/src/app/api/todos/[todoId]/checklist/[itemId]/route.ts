import { todoHandlers } from "#src/assistant/report/todo-handlers.ts";

export async function PATCH(
  request: Request,
  { params }: RouteContext<"/api/todos/[todoId]/checklist/[itemId]">,
) {
  const { todoId, itemId } = await params;
  return todoHandlers.changeChecklistItem(request, todoId, itemId);
}

export async function DELETE(
  request: Request,
  { params }: RouteContext<"/api/todos/[todoId]/checklist/[itemId]">,
) {
  const { todoId, itemId } = await params;
  return todoHandlers.deleteChecklistItem(request, todoId, itemId);
}
