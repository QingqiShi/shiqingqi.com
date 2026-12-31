import { z } from "zod";
import { signedInRoute } from "#src/auth/signed-in-route.ts";
import { getAgentsDb } from "#src/db/get-agents-db.ts";
import { inProject } from "#src/projects/in-project.ts";
import { saveValues } from "#src/values/save-values.ts";

const bodySchema = z.object({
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

/** Saves the user's changes to one agent. */
export const POST = signedInRoute(
  bodySchema,
  async ({ agentId, changes }, { projectId }) => {
    await inProject(getAgentsDb(), projectId, (scope) =>
      saveValues(scope, agentId, changes),
    );
    return new Response(null, { status: 204 });
  },
);
