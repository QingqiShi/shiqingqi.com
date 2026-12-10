import { HttpError } from "@tuja/server-auth/http-error";
import { makeAuth } from "@tuja/server-auth/make-auth";
import { makeCodeEmailBuilder } from "@tuja/server-email/make-code-email-builder";
import type { EmailSender } from "@tuja/server-email/types";
import { and, eq, isNotNull } from "drizzle-orm";
import { findPostgresError } from "#src/finance/db/find-postgres-error.ts";
import { users, VERIFIED_EMAIL_KEY } from "#src/finance/db/schema.ts";
import type { FinanceDb } from "#src/finance/db/types.ts";
import {
  asFinanceApp,
  type FinanceAppDb,
} from "#src/finance/db/with-household.ts";
import { resolveClientIp } from "#src/http/resolve-client-ip.ts";
import { FINANCE_NAME } from "../email/finance-name.ts";
import type {
  LimitFinanceRequest,
  RefundFinanceRequest,
} from "../http/types.ts";
import { financeAuthStore } from "./finance-auth-store.ts";
import { financeChallengeCookie } from "./finance-challenge-cookie.ts";
import { financeEmailCodeCookie } from "./finance-email-code-cookie.ts";
import { financeSessionCookie } from "./finance-session-cookie.ts";
import { isEmailRegistered } from "./is-email-registered.ts";
import { passkeyRpId } from "./passkey-rp-id.ts";

export interface AuthHandlerDeps {
  /** Null when finance has no database. */
  getDb: () => FinanceDb | null;
  now: () => Date;
  authSecret: () => string | undefined;
  limitRequest: LimitFinanceRequest;
  refundRequest: RefundFinanceRequest;
  isAllowedOrigin: (origin: string) => boolean;
  /** Null when Finance sends no email. */
  emailSender: () => EmailSender | null;
  /** Runs `task` after the response is sent, so that its time does not show in the response. */
  afterResponse: (task: () => Promise<void>) => void;
}

export type FinanceAuth = ReturnType<typeof makeFinanceAuth>;

/**
 * The parts of the shared sign-in that only Finance has. A new user is a
 * Member of no Household. The user then either makes one on the first-run
 * screen or accepts an invite.
 */
export const financeAuthConfig = {
  appName: "Finance",
  passkeyRpId,
  clientIp: (request: Request) => resolveClientIp(request.headers),
  postBucket: "auth",
  // A second user with the same verified Recovery email.
  toHttpError: (error: unknown) => {
    const postgres = findPostgresError(error);
    return postgres?.code === "23505" &&
      postgres.constraint === VERIFIED_EMAIL_KEY
      ? new HttpError(409, "email_registered")
      : undefined;
  },
  store: financeAuthStore,
  transaction: asFinanceApp,
  sessionCookie: financeSessionCookie,
  challengeCookie: financeChallengeCookie,
  emailCodeCookie: financeEmailCodeCookie,
  buildCodeEmail: makeCodeEmailBuilder(FINANCE_NAME),
  isEmailRegistered,
  findRecoveryUser: async (tx: FinanceAppDb, email: string) =>
    (
      await tx
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.email, email), isNotNull(users.emailVerifiedAt)))
        .limit(1)
    ).at(0)?.id ?? null,
  passkeyName: async (tx: FinanceAppDb, userId: string) => {
    const user = (
      await tx
        .select({ email: users.email, displayName: users.displayName })
        .from(users)
        .where(eq(users.id, userId))
    ).at(0);
    return user?.email ?? user?.displayName ?? "Finance";
  },
  createUser: async (
    tx: FinanceAppDb,
    { userId, email, now }: { userId: string; email: string; now: Date },
  ) => {
    // The first-run screen replaces the address with the person's name.
    await tx
      .insert(users)
      .values({ id: userId, displayName: email, email, emailVerifiedAt: now });
    return { ok: true };
  },
  signIn: () => Promise.resolve({ ok: true }),
} as const;

export function makeFinanceAuth(deps: AuthHandlerDeps) {
  return makeAuth({ ...deps, ...financeAuthConfig });
}
