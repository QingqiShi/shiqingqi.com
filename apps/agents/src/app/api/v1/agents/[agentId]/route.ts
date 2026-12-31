import { agentDefinition, partId } from "@tuja/agent-harness/agent-definition";
import { json } from "#src/auth/signed-in-route.ts";
import { agentPath } from "#src/console/agent-path.ts";
import { BASE_URL } from "#src/constants.ts";
import { getAgentsDb } from "#src/db/get-agents-db.ts";
import { agentAnswer } from "#src/integration/agent-answer.ts";
import { apiRoute } from "#src/integration/api-route.ts";
import { registeredAgents } from "#src/integration/registered-agents.ts";
import { changeProject, inProject } from "#src/projects/in-project.ts";
import { currentValues } from "#src/values/current-values.ts";

interface Params {
  agentId: string;
}

const MAX_BODY_BYTES = 1_000_000;

const NOT_REGISTERED = {
  error: "This app has no agent with this id. Register it with PUT first.",
};

const REFUSALS = {
  other_app:
    "Another app in this account registered an agent with this id, and the person may have deleted it since. Choose another id. If it is the same app under a new name, use a key with the old name: https://agents.qingqi.dev/connect lists the names.",
  too_many_agents:
    "The account has the most agents that it can have. Deleted agents count too: register one of them again under its id, or restore it on https://agents.qingqi.dev/settings.",
  project_full:
    "The texts of the project and their history take up all of its space.",
};

/** The words and settings of an agent that apply now. */
export const GET = apiRoute<Params>(
  async (_request, { agentId }, { projectId, app }) => {
    const answer = await inProject(getAgentsDb(), projectId, async (scope) => {
      const harness = await registeredAgents.find(scope, app, agentId);
      return (
        harness && agentAnswer(harness, await currentValues(scope, agentId))
      );
    });
    return answer ? json(answer) : json(NOT_REGISTERED, 404);
  },
);

/** Registers an agent, or replaces its parts. It never replaces words that the project has already. */
export const PUT = apiRoute<Params>(
  async (request, { agentId }, { projectId, app }) => {
    if (!partId.safeParse(agentId).success) {
      return json(
        { error: "The agent cannot have this id. Choose another one." },
        400,
      );
    }
    const text = await request.text();
    if (Buffer.byteLength(text) > MAX_BODY_BYTES) {
      return json({ error: "The definition is larger than 1 MB." }, 413);
    }
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return json({ error: "The body is not JSON." }, 400);
    }
    const definition = agentDefinition.safeParse(body);
    if (!definition.success) {
      return json(
        {
          error: "The definition is not valid.",
          issues: definition.error.issues.map(({ path, message }) => ({
            path: path.join("."),
            message,
          })),
        },
        400,
      );
    }
    const result = await changeProject(getAgentsDb(), projectId, (scope) =>
      registeredAgents.register(scope, app, agentId, definition.data),
    );
    if (result !== "registered") return json({ error: REFUSALS[result] }, 409);
    return json({ id: agentId, url: `${BASE_URL}${agentPath(agentId)}` });
  },
);

/** Deletes an agent of the app. The user can restore it on the site. */
export const DELETE = apiRoute<Params>(
  async (_request, { agentId }, { projectId, app }) => {
    const isRemoved = await changeProject(
      getAgentsDb(),
      projectId,
      async (scope) =>
        (await registeredAgents.find(scope, app, agentId)) !== undefined &&
        registeredAgents.remove(scope, agentId),
    );
    return isRemoved
      ? new Response(null, { status: 204 })
      : json(NOT_REGISTERED, 404);
  },
);
