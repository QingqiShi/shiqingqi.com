import { mailAccounts } from "#src/assistant/db/schema.ts";
import type { AssistantDb } from "#src/assistant/db/types.ts";
import {
  MailAccountAuthError,
  ImapSessionRefusedError,
} from "#src/assistant/mail/imap/mail-account-auth-error.ts";
import { MAIL_SERVERS } from "#src/assistant/mail/imap/mail-servers.ts";
import type {
  ImapConnector,
  ImapSession,
} from "#src/assistant/mail/imap/types.ts";
import { ownAccount } from "./own-account.ts";
import {
  CredentialUnreadableError,
  resolveMailAccountAuth,
  type MailAccountAuthDeps,
  type StoredAccount,
} from "./resolve-mail-account-auth.ts";

export interface MailAccountDeps {
  connector: ImapConnector;
  auth: MailAccountAuthDeps;
}

export async function storedCredential(
  db: AssistantDb,
  userId: string,
  accountId: string,
) {
  const row = (
    await db
      .select({ credential: mailAccounts.credential })
      .from(mailAccounts)
      .where(ownAccount(userId, accountId))
  ).at(0);
  if (!row) throw new CredentialUnreadableError();
  return row.credential;
}

/**
 * Logs in to the mail server of an account. When the server refuses an OAuth
 * access token that has not expired yet, as Outlook sometimes does, it refreshes
 * the token and tries once more. A second refusal throws
 * `ImapSessionRefusedError`: the provider accepted the refresh, so the
 * login itself still works.
 */
export async function openImapSession(
  db: AssistantDb,
  userId: string,
  account: StoredAccount,
  deps: MailAccountDeps,
): Promise<ImapSession> {
  const server = MAIL_SERVERS[account.provider];
  const auth = await resolveMailAccountAuth(db, userId, account, deps.auth);
  try {
    return await deps.connector(server, auth);
  } catch (error) {
    if (!(error instanceof MailAccountAuthError) || !("accessToken" in auth)) {
      throw error;
    }
  }
  const refreshed = await resolveMailAccountAuth(
    db,
    userId,
    // The first call can store a new refresh token, so read the credential again.
    {
      ...account,
      credential: await storedCredential(db, userId, account.id),
    },
    deps.auth,
    { forceRefresh: true },
  );
  try {
    return await deps.connector(server, refreshed);
  } catch (error) {
    if (error instanceof MailAccountAuthError) {
      throw new ImapSessionRefusedError(error.message);
    }
    throw error;
  }
}
