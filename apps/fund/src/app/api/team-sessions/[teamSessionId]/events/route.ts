import { z } from "zod";
import { json, requireReader } from "#src/auth/signed-in-route.ts";
import { fundBlobStore } from "#src/fund/blobs/fund-blob-store.ts";
import { listEventProcesses } from "#src/fund/runner-events/list-event-processes.ts";

/** The runner processes of a session that wrote events, each with the segments of its events stream, for a running session's page to read the newest. */
export async function GET(
  request: Request,
  ctx: RouteContext<"/api/team-sessions/[teamSessionId]/events">,
) {
  const userId = await requireReader(request);
  if (typeof userId !== "string") return userId;
  const teamSessionId = z.uuid().safeParse((await ctx.params).teamSessionId);
  if (!teamSessionId.success) return json({ error: "invalid_request" }, 400);
  const blobs = fundBlobStore();
  if (blobs === null) return json({ error: "not_configured" }, 503);
  return json({
    processes: await listEventProcesses(blobs, teamSessionId.data),
  });
}
