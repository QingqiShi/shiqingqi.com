import { z } from "zod";
import { apiKeyStore } from "#src/api-keys/api-key-store.ts";
import { signedInRoute } from "#src/auth/signed-in-route.ts";
import { getAgentsDb } from "#src/db/get-agents-db.ts";
import { changeProject } from "#src/projects/in-project.ts";

const bodySchema = z.object({ id: z.uuid() });

/** Deletes an API key, which stops working at once. The user can restore it. */
export const POST = signedInRoute(bodySchema, async ({ id }, { projectId }) => {
  await changeProject(getAgentsDb(), projectId, (scope) =>
    apiKeyStore.remove(scope, id),
  );
  return new Response(null, { status: 204 });
});
