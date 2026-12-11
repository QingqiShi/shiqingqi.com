import { z } from "zod";
import { json, requireReader } from "#src/auth/signed-in-route.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { fundBlobStore } from "#src/fund/blobs/fund-blob-store.ts";
import { loadTranscriptIndex } from "#src/fund/transcripts/load-transcript-index.ts";

const agentSchema = z.string().regex(/^[0-9A-Za-z][0-9A-Za-z_-]{0,199}$/);

/** The segments of an agent's transcript in a session, for the sheet that shows it to fetch them one at a time. */
export async function GET(
  request: Request,
  ctx: RouteContext<"/api/team-sessions/[teamSessionId]/transcript">,
) {
  const userId = await requireReader(request);
  if (typeof userId !== "string") return userId;
  const teamSessionId = z.uuid().safeParse((await ctx.params).teamSessionId);
  const agent = agentSchema.safeParse(
    new URL(request.url).searchParams.get("agent"),
  );
  if (!teamSessionId.success || !agent.success) {
    return json({ error: "invalid_request" }, 400);
  }
  const blobs = fundBlobStore();
  if (blobs === null) return json({ error: "not_configured" }, 503);
  const index = await loadTranscriptIndex(getFundDb(), blobs, {
    teamSessionId: teamSessionId.data,
    agent: agent.data,
  });
  if (index === null) return json({ error: "unknown_team_session" }, 404);
  return json(index);
}
