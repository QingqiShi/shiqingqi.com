import { z } from "zod";
import { json, requireReader } from "#src/auth/signed-in-route.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { loadLiveRecord } from "#src/fund/views/load-live-record.ts";

const afterSchema = z.coerce.number().int().min(0).max(2_147_483_647);

/** The session's status, its record after the position `after`, and the team now, for a page that follows the session live. */
export async function GET(
  request: Request,
  ctx: RouteContext<"/api/meetings/[meetingId]/record">,
) {
  const userId = await requireReader(request);
  if (typeof userId !== "string") return userId;
  const meetingId = z.uuid().safeParse((await ctx.params).meetingId);
  const after = afterSchema.safeParse(
    new URL(request.url).searchParams.get("after") ?? 0,
  );
  if (!meetingId.success || !after.success) {
    return json({ error: "invalid_request" }, 400);
  }
  const live = await loadLiveRecord(getFundDb(), meetingId.data, after.data);
  if (live === null) return json({ error: "unknown_meeting" }, 404);
  return json(live);
}
