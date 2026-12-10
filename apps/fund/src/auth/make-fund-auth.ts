import { authBodies } from "@tuja/server-auth/auth-bodies";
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
import { and, eq, ne } from "drizzle-orm";
import { users } from "#src/db/auth-schema.ts";
import type { FundDb } from "#src/db/types.ts";
import { fundAuthStore } from "./fund-auth-store.ts";
import { fundChallengeCookie } from "./fund-challenge-cookie.ts";
import { fundEmailCodeCookie } from "./fund-email-code-cookie.ts";
import { fundSessionCookie } from "./fund-session-cookie.ts";
import { maySignUp } from "./may-sign-up.ts";
import { passkeyRpId } from "./passkey-rp-id.ts";
import { resolveSession } from "./resolve-session.ts";

export interface AuthHandlerDeps {
  /** Null when the app has no database. */
  getDb: () => FundDb | null;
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
  /** Null when the fund sends no email. */
  emailSender: () => EmailSender | null;
  /** Runs `task` after the response is sent, so that the task does not add to the response time. */
  afterResponse: (task: () => Promise<void>) => void;
}

async function findUserId(tx: FundDb, email: string) {
  const user = await tx
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email));
  return user.at(0)?.id ?? null;
}

/** The fund's own settings for the shared sign-in: a user is an email address, and only one address may sign up. */
export const fundAuthConfig = {
  appName: "Paper Fund",
  passkeyRpId,
  postBucket: "auth",
  store: fundAuthStore,
  transaction: <T>(db: FundDb, run: (tx: FundDb) => Promise<T>) =>
    runTransaction(db, run),
  sessionCookie: fundSessionCookie,
  challengeCookie: fundChallengeCookie,
  emailCodeCookie: fundEmailCodeCookie,
  buildCodeEmail: makeCodeEmailBuilder({ en: "Paper Fund", zh: "模拟基金" }),
  isEmailRegistered: async (tx: FundDb, email: string) =>
    (await findUserId(tx, email)) !== null,
  findRecoveryUser: findUserId,
  passkeyName: async (tx: FundDb, userId: string) => {
    const user = await tx
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, userId));
    return user.at(0)?.email ?? "Paper Fund";
  },
  createUser: async (
    tx: FundDb,
    { userId, email, now }: { userId: string; email: string; now: Date },
  ) => {
    if (!maySignUp(email)) throw new HttpError(403, "sign_up_closed");
    const created = await tx
      .insert(users)
      .values({ id: userId, email, createdAt: now })
      .onConflictDoNothing()
      .returning({ id: users.id });
    if (created.length === 0) throw new HttpError(409, "email_registered");
    return {};
  },
  signIn: () => Promise.resolve({}),
} as const;

export type AuthHandlers = ReturnType<typeof makeFundAuth>;

/** The user of the session cookie. Throws a 401 when the request has no live sign-in session. */
async function requireUser(request: Request, { db, now }: AuthContext<FundDb>) {
  const token = readRequestCookie(request, fundSessionCookie.name);
  const resolved = token
    ? await resolveSession(db, token, { now, allowRefresh: false })
    : null;
  if (!resolved) throw new HttpError(401, "unauthorized");
  return { userId: resolved.session.userId };
}

/** Sets the user's email to `email`. Returns false when another user has that email. */
async function changeEmail(
  tx: FundDb,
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
 * The sign-in routes. A user signs in with a saved passkey. The one address
 * that may sign up gets an emailed code, then registers a passkey. A user who
 * lost every passkey recovers the account with a code sent to the user's
 * email. A signed-in user can add one more passkey, and can change the email
 * with an emailed code.
 */
export function makeFundAuth(deps: AuthHandlerDeps) {
  const auth = makeAuth({ ...deps, ...fundAuthConfig });
  // `createUser` also refuses a sign-up from such an address. This check runs first, so that no code is sent to it.
  const denySignUp = auth.handle(() =>
    Promise.reject(new HttpError(403, "sign_up_closed")),
  );
  return {
    ...auth.handlers,
    requestSignUp: async (request: Request) => {
      const body = authBodies.email.safeParse(
        await request
          .clone()
          .json()
          .catch(() => null),
      );
      return body.success && !maySignUp(body.data.email)
        ? denySignUp(request)
        : auth.handlers.requestSignUp(request);
    },
    ...auth.addPasskeyHandlers({ requireUser }),
    ...auth.emailChangeHandlers({ requireUser, changeEmail }),
  };
}
