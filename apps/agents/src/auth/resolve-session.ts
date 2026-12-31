import { runTransaction } from "@tuja/server-db/run-transaction";
import { and, eq, isNull } from "drizzle-orm";
import { users } from "#src/db/auth-schema.ts";
import type { AgentsDb } from "#src/db/types.ts";
import { projects } from "#src/projects/projects-schema.ts";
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
      sessionOf: async (session) => {
        const rows = await tx
          .select({ projectId: users.projectId })
          .from(users)
          .innerJoin(projects, eq(projects.id, users.projectId))
          .where(and(eq(users.id, session.userId), isNull(projects.deletedAt)));
        const user = rows.at(0);
        return user ? { ...session, projectId: user.projectId } : null;
      },
      mayRefresh: () => false,
    }),
  );
  return resolved?.session ?? null;
}
