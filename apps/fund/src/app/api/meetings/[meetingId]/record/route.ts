import { z } from "zod";
import { json, requireReader } from "#src/auth/signed-in-route.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { loadLiveRecord } from "#src/fund/views/load-live-record.ts";

const afterSchema = z.coerce.number().int().min(0).max(2_147_483_647);
const seatsSchema = z.string().max(64).optional();

/** The session's status, its record after the position `after`, and the team when it changed since the stamp `seats`, for a page that follows the session live. */
export async function GET(
  request: Request,
  ctx: RouteContext<"/api/meetings/[meetingId]/record">,
) {
  const userId = await requireReader(request);
  if (typeof userId !== "string") return userId;
  const meetingId = z.uuid().safeParse((await ctx.params).meetingId);
  const params = new URL(request.url).searchParams;
  const after = afterSchema.safeParse(params.get("after") ?? 0);
  const seats = seatsSchema.safeParse(params.get("seats") ?? undefined);
  if (!meetingId.success || !after.success || !seats.success) {
    return json({ error: "invalid_request" }, 400);
  }
  const live = await loadLiveRecord(
    getFundDb(),
    meetingId.data,
    after.data,
    seats.data,
  );
  if (live === null) return json({ error: "unknown_meeting" }, 404);
  return json(live);
}
