import { constantTimeEqual } from "@tuja/server-auth/constant-time-equal";
import { json } from "#src/auth/signed-in-route.ts";
import { readCachedEdits } from "#src/edits/read-cached-edits.ts";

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

/** The user's edits of one agent, for the server of the app that runs the agent. `readHarnessEdits` of `@tuja/agent-harness` calls it. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ agentId: string }> },
) {
  if (!hasReadSecret(request)) return json({ error: "unauthorized" }, 401);
  return json({ edits: await readCachedEdits((await params).agentId) });
}
