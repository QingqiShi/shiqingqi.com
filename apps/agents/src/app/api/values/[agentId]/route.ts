import { constantTimeEqual } from "@tuja/server-auth/constant-time-equal";
import { json } from "#src/auth/signed-in-route.ts";
import { getAgentsDb } from "#src/db/get-agents-db.ts";
import { currentValues } from "#src/values/current-values.ts";

function hasReadSecret(request: Request): boolean {
  const secret = process.env.AGENTS_READ_SECRET;
  return (
    !!secret &&
    constantTimeEqual(
      request.headers.get("Authorization") ?? "",
      `Bearer ${secret}`,
    )
  );
}

/** The values of one agent, for the server of the app that runs the agent. `readHarnessValues` of `@tuja/agent-harness` calls it. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ agentId: string }> },
) {
  if (!hasReadSecret(request)) return json({ error: "unauthorized" }, 401);
  const { agentId } = await params;
  return json({ values: await currentValues(getAgentsDb(), agentId) });
}
