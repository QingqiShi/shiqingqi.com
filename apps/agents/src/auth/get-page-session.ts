import { cookies } from "next/headers";
import "server-only";
import { getAgentsDb } from "#src/db/get-agents-db.ts";
import { agentsSessionCookie } from "./agents-session-cookie.ts";
import { resolveSession } from "./resolve-session.ts";
import type { AgentsSession } from "./types.ts";

/** The sign-in session of the page's visitor, or null. */
export async function getPageSession(): Promise<AgentsSession | null> {
  const token = (await cookies()).get(agentsSessionCookie.name)?.value;
  return token ? resolveSession(getAgentsDb(), token) : null;
}
