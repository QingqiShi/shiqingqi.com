import { z } from "zod";
import { json, requireReader } from "#src/auth/signed-in-route.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { fundBlobStore } from "#src/fund/blobs/fund-blob-store.ts";
import {
  loadTranscript,
  parseCursor,
} from "#src/fund/transcripts/load-transcript.ts";

const agentSchema = z.string().regex(/^[0-9A-Za-z_-]{1,200}$/);

/** One page of an agent's transcript in a session, after the cursor `after`, for the sheet that shows it. */
export async function GET(
  request: Request,
  ctx: RouteContext<"/api/team-sessions/[teamSessionId]/transcript">,
) {
  const userId = await requireReader(request);
  if (typeof userId !== "string") return userId;
  const { searchParams } = new URL(request.url);
  const teamSessionId = z.uuid().safeParse((await ctx.params).teamSessionId);
  const agent = agentSchema.safeParse(searchParams.get("agent"));
  const after = parseCursor(searchParams.get("after"));
  if (!teamSessionId.success || !agent.success || after === undefined) {
    return json({ error: "invalid_request" }, 400);
  }
  const blobs = fundBlobStore();
  if (blobs === null) return json({ error: "not_configured" }, 503);
  const page = await loadTranscript(getFundDb(), blobs, {
    teamSessionId: teamSessionId.data,
    agent: agent.data,
    after,
  });
  if (page === null) return json({ error: "unknown_team_session" }, 404);
  return json(page);
}
