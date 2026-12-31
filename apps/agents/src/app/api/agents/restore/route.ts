import { z } from "zod";
import { json, signedInRoute } from "#src/auth/signed-in-route.ts";
import { getAgentsDb } from "#src/db/get-agents-db.ts";
import { registeredAgents } from "#src/integration/registered-agents.ts";
import { changeProject } from "#src/projects/in-project.ts";

const bodySchema = z.object({
  /** The project that the page showed. Another tab can have signed in to another account since. */
  projectId: z.string(),
  id: z.string().min(1).max(200),
});

/** Brings back an agent that was deleted. */
export const POST = signedInRoute(
  bodySchema,
  async ({ projectId: shown, id }, { projectId }) => {
    if (shown !== projectId) return json({ error: "other_account" }, 409);
    const result = await changeProject(getAgentsDb(), projectId, (scope) =>
      registeredAgents.restore(scope, id),
    );
    return result === "restored"
      ? new Response(null, { status: 204 })
      : json({ error: result }, 409);
  },
);
