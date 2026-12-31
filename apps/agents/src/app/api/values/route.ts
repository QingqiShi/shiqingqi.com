import { z } from "zod";
import { json, signedInRoute } from "#src/auth/signed-in-route.ts";
import { acceptsChange } from "#src/console/accepts-change.ts";
import { getAgentsDb } from "#src/db/get-agents-db.ts";
import { registeredAgents } from "#src/integration/registered-agents.ts";
import { changeProject } from "#src/projects/in-project.ts";
import { saveValues } from "#src/values/save-values.ts";

const bodySchema = z.object({
  /** The project that the page showed. Another tab can have signed in to another account since. */
  projectId: z.string(),
  agentId: z.string().min(1).max(200),
  changes: z
    .array(
      z.object({
        key: z.string().min(1).max(200),
        value: z.string().max(50_000),
      }),
    )
    .max(100),
});

/** Saves the user's changes to one agent. It drops a change of a part that the app has removed since the user made it. */
export const POST = signedInRoute(
  bodySchema,
  async ({ projectId: shown, agentId, changes }, { projectId }) => {
    if (shown !== projectId) return json({ error: "other_account" }, 409);
    const result = await changeProject(
      getAgentsDb(),
      projectId,
      async (scope) => {
        const agent = (await registeredAgents.list(scope)).find(
          ({ id }) => id === agentId,
        );
        if (!agent) return "no_such_agent";
        return saveValues(
          scope,
          agentId,
          changes.filter((change) => acceptsChange(agent, change)),
        );
      },
    );
    if (result === "no_such_agent") return json({ error: result }, 404);
    if (result === "project_full") return json({ error: result }, 507);
    return new Response(null, { status: 204 });
  },
);
