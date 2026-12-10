import { lookups } from "#src/finance/db/lookups.ts";
import type { FinanceDb } from "#src/finance/db/types.ts";
import { asFinanceApp } from "#src/finance/db/with-household.ts";
import { financeAuthStore } from "./finance-auth-store.ts";
import { financeSessionCookie } from "./finance-session-cookie.ts";
import type { FinanceSession } from "./types.ts";

interface ResolvedSession {
  session: FinanceSession;
  /** True when the caller must send the session cookie again. */
  refreshed: boolean;
}

interface ResolveSessionOptions {
  now: Date;
  /** False when the caller cannot set a cookie, such as a server component. */
  allowRefresh: boolean;
}

/** The session of a token, with the user's oldest live membership, or null. A demo session is never renewed. */
export function resolveSession(
  db: FinanceDb,
  token: string,
  { now, allowRefresh }: ResolveSessionOptions,
): Promise<ResolvedSession | null> {
  return asFinanceApp(db, (tx) =>
    financeAuthStore.resolveSession<FinanceSession>(tx, token, {
      now,
      maxAgeSeconds: financeSessionCookie.maxAgeSeconds,
      sessionOf: async ({ sessionId, userId }) => {
        const membership = (await lookups.membershipsOfUser(tx, userId)).at(0);
        return membership
          ? {
              sessionId,
              userId,
              householdId: membership.householdId,
              memberId: membership.memberId,
              role: membership.role,
              readOnly: membership.demo,
            }
          : null;
      },
      mayRefresh: (session) => allowRefresh && !session.readOnly,
    }),
  );
}

/**
 * The user of a token if the user is a Member of no Household, or else null.
 * That user can only use the first-run screen or accept an invite.
 */
export function resolveNewUser(
  db: FinanceDb,
  token: string,
  now: Date,
): Promise<{ userId: string } | null> {
  return asFinanceApp(db, async (tx) => {
    const resolved = await financeAuthStore.resolveSession(tx, token, {
      now,
      maxAgeSeconds: financeSessionCookie.maxAgeSeconds,
      sessionOf: async ({ userId }) =>
        (await lookups.membershipsOfUser(tx, userId)).length === 0
          ? { userId }
          : null,
      mayRefresh: () => false,
    });
    return resolved?.session ?? null;
  });
}
