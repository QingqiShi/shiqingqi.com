import { HttpError } from "@tuja/server-auth/http-error";
import {
  makeAuth,
  type AuthRateLimitBucket,
} from "@tuja/server-auth/make-auth";
import type {
  AuthContext,
  AuthRateLimitResult,
} from "@tuja/server-auth/make-auth-route-kit";
import { readRequestCookie } from "@tuja/server-auth/read-request-cookie";
import { runTransaction } from "@tuja/server-db/run-transaction";
import { makeCodeEmailBuilder } from "@tuja/server-email/make-code-email-builder";
import type { EmailSender } from "@tuja/server-email/types";
import { and, eq, ne, sql } from "drizzle-orm";
import { users } from "#src/db/auth-schema.ts";
import type { TripsDb } from "#src/db/types.ts";
import { passkeyRpId } from "./passkey-rp-id.ts";
import { resolveSession } from "./resolve-session.ts";
import { tripsAuthStore } from "./trips-auth-store.ts";
import { tripsChallengeCookie } from "./trips-challenge-cookie.ts";
import { tripsEmailCodeCookie } from "./trips-email-code-cookie.ts";
import { tripsSessionCookie } from "./trips-session-cookie.ts";

export interface AuthHandlerDeps {
  /** Null when the app has no database. */
  getDb: () => TripsDb | null;
  now: () => Date;
  authSecret: () => string | undefined;
  isAllowedOrigin: (origin: string) => boolean;
  /** Counts one request of `identifier` against the limit of `bucket`. */
  limitRequest: (
    bucket: AuthRateLimitBucket,
    identifier: string,
  ) => Promise<AuthRateLimitResult>;
  /** Gives back one request of `identifier` that `bucket` counted. */
  refundRequest: (
    bucket: AuthRateLimitBucket,
    identifier: string,
  ) => Promise<void>;
  clientIp: (request: Request) => string;
  /** Null when Trips sends no email. */
  emailSender: () => EmailSender | null;
  /** Runs `task` after the response is sent, so that its time does not show in the response. */
  afterResponse: (task: () => Promise<void>) => void;
}

async function findUserId(tx: TripsDb, email: string) {
  const user = await tx
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email));
  return user.at(0)?.id ?? null;
}

/** Brings a deleted account back with its trips and conversations. The user must have proved that the email is theirs. */
async function restoreUser(tx: TripsDb, userId: string) {
  await tx.update(users).set({ deletedAt: null }).where(eq(users.id, userId));
}

/** The parts of the shared sign-in that Trips supplies. A Trips user is an email address and nothing more. */
export const tripsAuthConfig = {
  appName: "Trips",
  passkeyRpId,
  postBucket: "auth",
  store: tripsAuthStore,
  transaction: <T>(db: TripsDb, run: (tx: TripsDb) => Promise<T>) =>
    runTransaction(db, run),
  sessionCookie: tripsSessionCookie,
  challengeCookie: tripsChallengeCookie,
  emailCodeCookie: tripsEmailCodeCookie,
  buildCodeEmail: makeCodeEmailBuilder({ en: "Trips", zh: "旅行计划" }),
  isEmailRegistered: async (tx: TripsDb, email: string) =>
    (await findUserId(tx, email)) !== null,
  findRecoveryUser: findUserId,
  passkeyName: async (tx: TripsDb, userId: string) => {
    const user = await tx
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, userId));
    return user.at(0)?.email ?? "Trips";
  },
  createUser: async (
    tx: TripsDb,
    { userId, email, now }: { userId: string; email: string; now: Date },
  ) => {
    const created = await tx
      .insert(users)
      .values({ id: userId, email, createdAt: now })
      .onConflictDoNothing()
      .returning({ id: users.id });
    if (created.length === 0) throw new HttpError(409, "email_registered");
    return {};
  },
  signIn: () => Promise.resolve({}),
  afterRecovery: restoreUser,
} as const;

export type AuthHandlers = ReturnType<typeof makeTripsAuth>;

/** The user of the request's session cookie. Throws a 401 when the request has no live session. */
async function requireUser(
  request: Request,
  { db, now }: AuthContext<TripsDb>,
) {
  const token = readRequestCookie(request, tripsSessionCookie.name);
  const resolved = token
    ? await resolveSession(db, token, { now, allowRefresh: false })
    : null;
  if (!resolved) throw new HttpError(401, "unauthorized");
  return { userId: resolved.session.userId };
}

/**
 * Runs `trips_forget_user`, which marks the account as deleted. That closes
 * the trips that only this user owns, for all their members, and takes the
 * user out of the others. Everything that the user made stays, and
 * `restoreUser` brings it back.
 */
async function deleteUser(tx: TripsDb, userId: string) {
  await tx.execute(sql`select public.trips_forget_user(${userId})`);
  const user = await tx
    .select({ email: users.email })
    .from(users)
    .where(eq(users.id, userId));
  return { email: user.at(0)?.email ?? null };
}

/** Sets the user's email. Returns false when another user already has it. */
async function changeEmail(
  tx: TripsDb,
  { userId, email }: { userId: string; email: string },
) {
  const taken = await tx
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.email, email), ne(users.id, userId)));
  if (taken.length > 0) return false;
  await tx.update(users).set({ email }).where(eq(users.id, userId));
  return true;
}

/**
 * The auth routes of Trips:
 * - sign-in with a saved passkey;
 * - sign-up with an emailed code, then a passkey;
 * - recovery, for a user who lost every passkey or deleted the account, with
 *   a code sent to the user's email;
 * - for a signed-in user: adding a passkey, changing the email with an
 *   emailed code, and deleting the account after a check with one of the
 *   user's passkeys.
 */
export function makeTripsAuth(deps: AuthHandlerDeps) {
  const auth = makeAuth({ ...deps, ...tripsAuthConfig });
  return {
    ...auth.handlers,
    ...auth.addPasskeyHandlers({ requireUser }),
    ...auth.emailChangeHandlers({ requireUser, changeEmail }),
    ...auth.deleteAccountHandlers({ requireUser, deleteUser }),
  };
}
