import { randomUUID } from "node:crypto";
import { HttpError } from "@tuja/server-auth/http-error";
import {
  makeAuth,
  type AuthRateLimitBucket,
} from "@tuja/server-auth/make-auth";
import type { AuthRateLimitResult } from "@tuja/server-auth/make-auth-route-kit";
import { readRequestCookie } from "@tuja/server-auth/read-request-cookie";
import { runTransaction } from "@tuja/server-db/run-transaction";
import { makeCodeEmailBuilder } from "@tuja/server-email/make-code-email-builder";
import type { EmailSender } from "@tuja/server-email/types";
import { eq, inArray } from "drizzle-orm";
import { users } from "#src/db/auth-schema.ts";
import type { AgentsDb } from "#src/db/types.ts";
import { projects } from "#src/projects/projects-schema.ts";
import { agentsAuthStore } from "./agents-auth-store.ts";
import { agentsChallengeCookie } from "./agents-challenge-cookie.ts";
import { agentsEmailCodeCookie } from "./agents-email-code-cookie.ts";
import { agentsSessionCookie } from "./agents-session-cookie.ts";
import { passkeyRpId } from "./passkey-rp-id.ts";
import { resolveSession } from "./resolve-session.ts";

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

async function requireUser(request: Request, { db }: { db: AgentsDb }) {
  const token = readRequestCookie(request, agentsSessionCookie.name);
  const session = token ? await resolveSession(db, token) : null;
  if (!session) throw new HttpError(401, "unauthorized");
  return session;
}

/**
 * Marks the user's project as deleted, which stops its keys and sessions. The
 * user, agents, texts and keys stay, and `restoreUser` brings them back.
 */
export async function deleteUser(tx: AgentsDb, userId: string) {
  const found = await tx
    .select({ email: users.email, projectId: users.projectId })
    .from(users)
    .where(eq(users.id, userId));
  const user = found.at(0);
  if (user) {
    await tx
      .update(projects)
      .set({ deletedAt: new Date() })
      .where(eq(projects.id, user.projectId));
  }
  return { email: user?.email ?? null };
}

/** Brings a deleted account back with everything in it. The user must have proved that the email is theirs. */
async function restoreUser(tx: AgentsDb, userId: string) {
  await tx
    .update(projects)
    .set({ deletedAt: null })
    .where(
      inArray(
        projects.id,
        tx
          .select({ id: users.projectId })
          .from(users)
          .where(eq(users.id, userId)),
      ),
    );
}

/** The app's own settings for the shared sign-in: a user is an email address, and gets a project of their own. */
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
    const projectId = randomUUID();
    await tx.insert(projects).values({ id: projectId });
    const created = await tx
      .insert(users)
      .values({
        id: userId,
        email,
        projectId,
        createdAt: now,
      })
      .onConflictDoNothing()
      .returning({ id: users.id });
    if (created.length === 0) throw new HttpError(409, "email_registered");
    return {};
  },
  signIn: () => Promise.resolve({}),
  afterRecovery: restoreUser,
} as const;

/**
 * The sign-in routes. Anyone can sign up with an emailed code and a passkey,
 * and signs in with a saved passkey. A user who lost every passkey recovers
 * the account with a code sent to the user's email. A user can also delete the
 * account, and gets it back by the same recovery.
 */
export function makeAgentsAuth(deps: AuthHandlerDeps) {
  const auth = makeAuth({ ...deps, ...agentsAuthConfig });
  return {
    ...auth.handlers,
    ...auth.deleteAccountHandlers({ requireUser, deleteUser }),
  };
}
