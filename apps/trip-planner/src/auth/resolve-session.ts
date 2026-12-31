import { runTransaction } from "@tuja/server-db/run-transaction";
import { and, eq, isNull } from "drizzle-orm";
import { users } from "#src/db/auth-schema.ts";
import type { TripsDb } from "#src/db/types.ts";
import { tripsAuthStore } from "./trips-auth-store.ts";
import { tripsSessionCookie } from "./trips-session-cookie.ts";
import type { TripsSession } from "./types.ts";

interface ResolvedSession {
  session: TripsSession;
  /** True when the caller must send the session cookie again. */
  refreshed: boolean;
}

interface ResolveSessionOptions {
  now: Date;
  /** False where the caller cannot set a cookie, e.g. a server component. */
  allowRefresh: boolean;
}

/** The live session of a token, or null. A deleted account has none. */
export function resolveSession(
  db: TripsDb,
  token: string,
  { now, allowRefresh }: ResolveSessionOptions,
): Promise<ResolvedSession | null> {
  return runTransaction(db, (tx) =>
    tripsAuthStore.resolveSession<TripsSession>(tx, token, {
      now,
      maxAgeSeconds: tripsSessionCookie.maxAgeSeconds,
      sessionOf: async (session) => {
        const user = await tx
          .select({ id: users.id })
          .from(users)
          .where(and(eq(users.id, session.userId), isNull(users.deletedAt)));
        return user.length > 0 ? session : null;
      },
      mayRefresh: () => allowRefresh,
    }),
  );
}
