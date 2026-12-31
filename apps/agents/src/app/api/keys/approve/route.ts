import { z } from "zod";
import { keyRequestStore } from "#src/api-keys/key-request-store.ts";
import { json, signedInRoute } from "#src/auth/signed-in-route.ts";
import { getAgentsDb } from "#src/db/get-agents-db.ts";
import { changeProject } from "#src/projects/in-project.ts";

const bodySchema = z.object({
  /** The project of the account that the page named. Another tab can have signed in to another account since. */
  projectId: z.string(),
  id: z.uuid(),
});

/** Lets the key of a request open the project of the signed-in user. */
export const POST = signedInRoute(
  bodySchema,
  async ({ projectId: shown, id }, { projectId }) => {
    if (shown !== projectId) return json({ error: "other_account" }, 409);
    const result = await changeProject(getAgentsDb(), projectId, (scope) =>
      keyRequestStore.approve(scope, id, new Date()),
    );
    return result === "approved"
      ? new Response(null, { status: 204 })
      : json({ error: result }, 409);
  },
);
