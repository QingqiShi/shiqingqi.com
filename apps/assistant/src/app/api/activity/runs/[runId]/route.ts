import { activityHandlers } from "#src/assistant/activity/activity-handlers.ts";

export async function GET(
  request: Request,
  { params }: RouteContext<"/api/activity/runs/[runId]">,
) {
  return activityHandlers.runUpdate(request, (await params).runId);
}
