import { z } from "zod";
import { json, requireReader } from "#src/auth/signed-in-route.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { loadLiveMessageLog } from "#src/fund/views/load-live-message-log.ts";

const afterSchema = z.coerce.number().int().min(0).max(2_147_483_647);
const agentsSchema = z.string().max(64).optional();

/** The session's status, its message log after the position `after`, and the team when it changed since the stamp `agents`, for a page that follows the session live. */
export async function GET(
  request: Request,
  ctx: RouteContext<"/api/team-sessions/[teamSessionId]/message-log">,
) {
  const userId = await requireReader(request);
  if (typeof userId !== "string") return userId;
  const teamSessionId = z.uuid().safeParse((await ctx.params).teamSessionId);
  const params = new URL(request.url).searchParams;
  const after = afterSchema.safeParse(params.get("after") ?? 0);
  const agents = agentsSchema.safeParse(params.get("agents") ?? undefined);
  if (!teamSessionId.success || !after.success || !agents.success) {
    return json({ error: "invalid_request" }, 400);
  }
  const live = await loadLiveMessageLog(
    getFundDb(),
    teamSessionId.data,
    after.data,
    agents.data,
  );
  if (live === null) return json({ error: "unknown_team_session" }, 404);
  return json(live);
}
