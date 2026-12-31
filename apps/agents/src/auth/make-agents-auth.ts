import { authBodies } from "@tuja/server-auth/auth-bodies";
import { HttpError } from "@tuja/server-auth/http-error";
import {
  makeAuth,
  type AuthRateLimitBucket,
} from "@tuja/server-auth/make-auth";
import type { AuthRateLimitResult } from "@tuja/server-auth/make-auth-route-kit";
import { runTransaction } from "@tuja/server-db/run-transaction";
import { makeCodeEmailBuilder } from "@tuja/server-email/make-code-email-builder";
import type { EmailSender } from "@tuja/server-email/types";
import { eq } from "drizzle-orm";
import { users } from "#src/db/auth-schema.ts";
import type { AgentsDb } from "#src/db/types.ts";
import { FIRST_PARTY_PROJECT_ID } from "#src/projects/first-party-project-id.ts";
import { agentsAuthStore } from "./agents-auth-store.ts";
import { agentsChallengeCookie } from "./agents-challenge-cookie.ts";
import { agentsEmailCodeCookie } from "./agents-email-code-cookie.ts";
import { agentsSessionCookie } from "./agents-session-cookie.ts";
import { maySignUp } from "./may-sign-up.ts";
import { passkeyRpId } from "./passkey-rp-id.ts";

interface AuthHandlerDeps {
  /** Null when the app has no database. */
  getDb: () => AgentsDb | null;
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
  /** Null when the app sends no email. */
  emailSender: () => EmailSender | null;
  /** Runs `task` after the response is sent, so that the task does not add to the response time. */
  afterResponse: (task: () => Promise<void>) => void;
}

async function findUserId(tx: AgentsDb, email: string) {
  const user = await tx
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email));
  return user.at(0)?.id ?? null;
}

/** The app's own settings for the shared sign-in: a user is an email address, and only one address may sign up. */
export const agentsAuthConfig = {
  appName: "Agents",
  passkeyRpId,
  postBucket: "auth",
  store: agentsAuthStore,
  transaction: <T>(db: AgentsDb, run: (tx: AgentsDb) => Promise<T>) =>
    runTransaction(db, run),
  sessionCookie: agentsSessionCookie,
  challengeCookie: agentsChallengeCookie,
  emailCodeCookie: agentsEmailCodeCookie,
  buildCodeEmail: makeCodeEmailBuilder({ en: "Agents", zh: "智能体" }),
  isEmailRegistered: async (tx: AgentsDb, email: string) =>
    (await findUserId(tx, email)) !== null,
  findRecoveryUser: findUserId,
  passkeyName: async (tx: AgentsDb, userId: string) => {
    const user = await tx
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, userId));
    return user.at(0)?.email ?? "Agents";
  },
  createUser: async (
    tx: AgentsDb,
    { userId, email, now }: { userId: string; email: string; now: Date },
  ) => {
    if (!maySignUp(email)) throw new HttpError(403, "sign_up_closed");
    const created = await tx
      .insert(users)
      .values({
        id: userId,
        email,
        projectId: FIRST_PARTY_PROJECT_ID,
        createdAt: now,
      })
      .onConflictDoNothing()
      .returning({ id: users.id });
    if (created.length === 0) throw new HttpError(409, "email_registered");
    return {};
  },
  signIn: () => Promise.resolve({}),
} as const;

/**
 * The sign-in routes. A user signs in with a saved passkey. The one address
 * that may sign up gets an emailed code, then registers a passkey. A user who
 * lost every passkey recovers the account with a code sent to the user's
 * email.
 */
export function makeAgentsAuth(deps: AuthHandlerDeps) {
  const auth = makeAuth({ ...deps, ...agentsAuthConfig });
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
  };
}
