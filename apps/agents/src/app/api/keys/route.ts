import { z } from "zod";
import { apiKeyStore } from "#src/api-keys/api-key-store.ts";
import { json, signedInRoute } from "#src/auth/signed-in-route.ts";
import { getAgentsDb } from "#src/db/get-agents-db.ts";
import { changeProject } from "#src/projects/in-project.ts";

/** Creates an API key. The answer is the only place that ever holds the whole key. */
export const POST = signedInRoute(
  z.object({}),
  async (_body, { projectId }) => {
    const key = await changeProject(
      getAgentsDb(),
      projectId,
      apiKeyStore.create,
    );
    return key === null ? json({ error: "too_many_keys" }, 409) : json({ key });
  },
);
