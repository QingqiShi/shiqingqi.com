import { z } from "zod";
import { signedInRoute } from "#src/auth/signed-in-route.ts";
import { getAgentsDb } from "#src/db/get-agents-db.ts";
import { clearCachedEdits } from "#src/edits/read-cached-edits.ts";
import { saveEdits } from "#src/edits/save-edits.ts";

const bodySchema = z.object({
  agentId: z.string().min(1).max(200),
  changes: z
    .array(
      z.object({
        key: z.string().min(1).max(200),
        value: z.string().max(50_000).nullable(),
      }),
    )
    .max(100),
});

/** Saves the user's edits of one agent. */
export const POST = signedInRoute(bodySchema, async ({ agentId, changes }) => {
  await saveEdits(getAgentsDb(), agentId, changes);
  clearCachedEdits(agentId);
  return new Response(null, { status: 204 });
});
