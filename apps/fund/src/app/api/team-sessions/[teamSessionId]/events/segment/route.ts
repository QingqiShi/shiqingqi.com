import { z } from "zod";
import { json, requireReader } from "#src/auth/signed-in-route.ts";
import { fundBlobStore } from "#src/fund/blobs/fund-blob-store.ts";
import { RUNNER_EVENTS_VERSION } from "#src/fund/runner/runner-event-item.ts";
import { eventItems } from "#src/fund/runner-events/event-items.ts";
import { eventsFolder } from "#src/fund/runner-events/events-folder.ts";
import {
  segmentNameSchema,
  segmentPathname,
} from "#src/fund/streams/segment-name.ts";
import { segmentResponse } from "#src/fund/streams/segment-response.ts";

const querySchema = z.object({
  process: z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  name: segmentNameSchema,
  // The version is in the URL so that a browser never keeps a sealed segment of an older event format.
  v: z.literal(String(RUNNER_EVENTS_VERSION)),
  after: z.coerce.number().int().min(0).max(2_147_483_647).default(0),
});

/** One segment of a runner process's events stream, from the line `after` on (`segmentResponse`). An event's line is its place in the stream. */
export async function GET(
  request: Request,
  ctx: RouteContext<"/api/team-sessions/[teamSessionId]/events/segment">,
) {
  const userId = await requireReader(request);
  if (typeof userId !== "string") return userId;
  const teamSessionId = z.uuid().safeParse((await ctx.params).teamSessionId);
  const query = querySchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  if (!teamSessionId.success || !query.success) {
    return json({ error: "invalid_request" }, 400);
  }
  const blobs = fundBlobStore();
  if (blobs === null) return json({ error: "not_configured" }, 503);
  const { process, name, after } = query.data;
  return segmentResponse(
    request,
    blobs,
    segmentPathname(eventsFolder(teamSessionId.data, process), name),
    {
      after,
      parse: eventItems,
      lineOf: (_event, index, fromLine) => fromLine + index,
    },
  );
}
