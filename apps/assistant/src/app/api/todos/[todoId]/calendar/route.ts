import { todoHandlers } from "#src/assistant/report/todo-handlers.ts";

type Context = RouteContext<"/api/todos/[todoId]/calendar">;

export async function POST(request: Request, { params }: Context) {
  return todoHandlers.addTimeBlock(request, (await params).todoId);
}

export async function PUT(request: Request, { params }: Context) {
  return todoHandlers.moveTimeBlock(request, (await params).todoId);
}

export async function PATCH(request: Request, { params }: Context) {
  return todoHandlers.adoptTimeBlock(request, (await params).todoId);
}

export async function DELETE(request: Request, { params }: Context) {
  return todoHandlers.removeTimeBlock(request, (await params).todoId);
}
