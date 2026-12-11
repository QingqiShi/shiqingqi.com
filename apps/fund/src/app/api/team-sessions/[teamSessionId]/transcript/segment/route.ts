import { z } from "zod";
import { json, requireReader } from "#src/auth/signed-in-route.ts";
import { fundBlobStore } from "#src/fund/blobs/fund-blob-store.ts";
import {
  agentSessionId,
  TRANSCRIPT_VERSION,
  type TranscriptEntry,
} from "#src/fund/runner/transcript-entry.ts";
import {
  segmentNameSchema,
  segmentPathname,
} from "#src/fund/streams/segment-name.ts";
import { segmentResponse } from "#src/fund/streams/segment-response.ts";
import {
  transcriptFolder,
  transcriptItems,
} from "#src/fund/transcripts/decode-transcript.ts";

const querySchema = z.object({
  agent: z.string().regex(/^[0-9A-Za-z][0-9A-Za-z_-]{0,199}$/),
  agentSession: agentSessionId,
  name: segmentNameSchema,
  // The version is in the URL so that a browser never keeps a sealed segment of an older entry format.
  v: z.literal(String(TRANSCRIPT_VERSION)),
  after: z.coerce.number().int().min(0).max(2_147_483_647).default(0),
});

/** One segment of an agent's transcript, from the line `after` on (`segmentResponse`). */
export async function GET(
  request: Request,
  ctx: RouteContext<"/api/team-sessions/[teamSessionId]/transcript/segment">,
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
  const { agent, agentSession, name, after } = query.data;
  return segmentResponse<TranscriptEntry>(
    request,
    blobs,
    segmentPathname(
      transcriptFolder(teamSessionId.data, agent, agentSession),
      name,
    ),
    { after, parse: transcriptItems, lineOf: (entry) => entry.line },
  );
}
