import type { MailAccountStatus } from "#src/assistant/db/schema.ts";
import {
  MailAccountAuthError,
  ImapSessionRefusedError,
} from "#src/assistant/mail/imap/mail-account-auth-error.ts";
import { OAuthTokenError } from "#src/assistant/mail/oauth/oauth-token-error.ts";
import {
  CredentialUnreadableError,
  OAuthNotConfiguredError,
} from "./resolve-mail-account-auth.ts";

export const SYNC_ERROR_CODES = [
  "login_refused",
  "password_refused",
  "session_refused",
  "token_revoked",
  "token_refresh_failed",
  "credential_unreadable",
  "not_configured",
  "sync_failed",
] as const;
export type SyncErrorCode = (typeof SYNC_ERROR_CODES)[number];

/** The codes of a login that cannot work until the user reconnects the account. */
export const RECONNECT_CODES: ReadonlySet<string> = new Set([
  "login_refused",
  "token_revoked",
  "credential_unreadable",
] satisfies SyncErrorCode[]);

const MAX_MESSAGE_CHARS = 300;

/**
 * Maps a failed login or run to the status, code and message that the account
 * stores. Status `reconnect` stops the crons from trying again, because the
 * stored login cannot work until the user reconnects the account. A refused
 * password gets status `error` here: providers also refuse a good password for
 * a while, and `recordAccountError` decides when the refusals have lasted too
 * long. The message never holds a secret, because none of these errors carries
 * one.
 */
export function describeSyncError(error: unknown): {
  status: MailAccountStatus;
  code: SyncErrorCode;
  message: string;
} {
  const message = (error instanceof Error ? error.message : String(error))
    .replace(/\s+/g, " ")
    .slice(0, MAX_MESSAGE_CHARS);
  if (error instanceof MailAccountAuthError) {
    return { status: "error", code: "password_refused", message };
  }
  if (error instanceof ImapSessionRefusedError) {
    return { status: "error", code: "session_refused", message };
  }
  if (error instanceof CredentialUnreadableError) {
    return { status: "reconnect", code: "credential_unreadable", message };
  }
  if (error instanceof OAuthTokenError) {
    return error.needsReconnect
      ? { status: "reconnect", code: "token_revoked", message }
      : { status: "error", code: "token_refresh_failed", message };
  }
  if (error instanceof OAuthNotConfiguredError) {
    return { status: "error", code: "not_configured", message };
  }
  return { status: "error", code: "sync_failed", message };
}
