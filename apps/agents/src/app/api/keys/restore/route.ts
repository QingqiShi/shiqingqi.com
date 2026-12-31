import { z } from "zod";
import { apiKeyStore } from "#src/api-keys/api-key-store.ts";
import { json, signedInRoute } from "#src/auth/signed-in-route.ts";
import { getAgentsDb } from "#src/db/get-agents-db.ts";
import { changeProject } from "#src/projects/in-project.ts";

const bodySchema = z.object({ id: z.uuid() });

/** Makes a deleted API key work again. */
export const POST = signedInRoute(bodySchema, async ({ id }, { projectId }) => {
  const result = await changeProject(getAgentsDb(), projectId, (scope) =>
    apiKeyStore.restore(scope, id),
  );
  return result === "restored"
    ? new Response(null, { status: 204 })
    : json({ error: result }, 409);
});
