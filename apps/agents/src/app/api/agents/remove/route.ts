import { z } from "zod";
import { json, signedInRoute } from "#src/auth/signed-in-route.ts";
import { getAgentsDb } from "#src/db/get-agents-db.ts";
import { registeredAgents } from "#src/integration/registered-agents.ts";
import { changeProject } from "#src/projects/in-project.ts";

const bodySchema = z.object({
  /** The project that the page showed. Another tab can have signed in to another account since. */
  projectId: z.string(),
  agentId: z.string().min(1).max(200),
});

/** Deletes an agent that an app registered, with every version of its words. */
export const POST = signedInRoute(
  bodySchema,
  async ({ projectId: shown, agentId }, { projectId }) => {
    if (shown !== projectId) return json({ error: "other_account" }, 409);
    const isRemoved = await changeProject(getAgentsDb(), projectId, (scope) =>
      registeredAgents.remove(scope, agentId),
    );
    return isRemoved
      ? new Response(null, { status: 204 })
      : json({ error: "no_such_agent" }, 404);
  },
);
