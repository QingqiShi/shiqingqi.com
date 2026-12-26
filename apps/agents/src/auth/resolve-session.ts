import { runTransaction } from "@tuja/server-db/run-transaction";
import type { AgentsDb } from "#src/db/types.ts";
import { agentsAuthStore } from "./agents-auth-store.ts";
import { agentsSessionCookie } from "./agents-session-cookie.ts";
import type { AgentsSession } from "./types.ts";

/** The live sign-in session of a token, or null. It never renews the session, which ends 400 days after the sign-in. */
export async function resolveSession(
  db: AgentsDb,
  token: string,
): Promise<AgentsSession | null> {
  const resolved = await runTransaction(db, (tx) =>
    agentsAuthStore.resolveSession<AgentsSession>(tx, token, {
      now: new Date(),
      maxAgeSeconds: agentsSessionCookie.maxAgeSeconds,
      sessionOf: (session) => Promise.resolve(session),
      mayRefresh: () => false,
    }),
  );
  return resolved?.session ?? null;
}
