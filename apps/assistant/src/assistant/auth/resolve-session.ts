import { runTransaction } from "@tuja/server-db/run-transaction";
import type { AssistantDb } from "#src/assistant/db/types.ts";
import { assistantAuthStore } from "./assistant-auth-store.ts";
import { assistantSessionCookie } from "./assistant-session-cookie.ts";
import type { AssistantSession } from "./types.ts";
import { verifiedSession } from "./verified-session.ts";

interface ResolvedSession {
  session: AssistantSession;
  /** True when the caller must send the session cookie again. */
  refreshed: boolean;
}

interface ResolveSessionOptions {
  now: Date;
  /** False where the caller cannot set a cookie, e.g. a server component. */
  allowRefresh: boolean;
}

/** The live session of a token, or null. */
export function resolveSession(
  db: AssistantDb,
  token: string,
  { now, allowRefresh }: ResolveSessionOptions,
): Promise<ResolvedSession | null> {
  return runTransaction(db, (tx) =>
    assistantAuthStore.resolveSession<AssistantSession>(tx, token, {
      now,
      maxAgeSeconds: assistantSessionCookie.maxAgeSeconds,
      sessionOf: (session) => Promise.resolve(verifiedSession(session)),
      mayRefresh: () => allowRefresh,
    }),
  );
}
