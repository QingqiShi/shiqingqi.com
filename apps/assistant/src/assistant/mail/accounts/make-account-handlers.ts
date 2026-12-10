import { z } from "zod";
import { mailAccounts } from "#src/assistant/db/schema.ts";
import {
  assistantJson,
  assistantNoContent,
} from "#src/assistant/http/assistant-json.ts";
import { guardRequest } from "#src/assistant/http/guard-request.ts";
import { MailAccountAuthError } from "#src/assistant/mail/imap/mail-account-auth-error.ts";
import { MAIL_SERVERS } from "#src/assistant/mail/imap/mail-servers.ts";
import type { MailHandlerDeps } from "#src/assistant/mail/types.ts";
import { checkAccount } from "./check-account.ts";
import { ownAccount } from "./own-account.ts";
import { saveAccount } from "./save-account.ts";

const passwordBody = z.object({
  address: z.email().max(320),
  appPassword: z.string().trim().min(1).max(100),
});

async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export function makeAccountHandlers(deps: MailHandlerDeps) {
  /**
   * Connects a mail account with an app-specific password. It logs in to the
   * IMAP server with the password first, and stores the login only when the
   * server accepts it.
   */
  function connectWithPassword(provider: "icloud" | "gmail") {
    return async (request: Request): Promise<Response> => {
      const session = await guardRequest(deps, request, { write: true });
      if (session instanceof Response) return session;
      const mail = deps.getMailDeps();
      if (!mail)
        return assistantJson({ error: "not-configured" }, { status: 503 });
      const body = passwordBody.safeParse(await readJson(request));
      if (!body.success) {
        return assistantJson({ error: "invalid-body" }, { status: 400 });
      }
      const address = body.data.address.toLowerCase();
      const password = body.data.appPassword.replace(/\s+/g, "");
      try {
        const mailAccount = await mail.connector(MAIL_SERVERS[provider], {
          user: address,
          pass: password,
        });
        await mailAccount.close().catch(() => undefined);
      } catch (error) {
        if (error instanceof MailAccountAuthError) {
          return assistantJson({ error: "login-refused" }, { status: 400 });
        }
        return assistantJson(
          { error: "mail-server-unreachable" },
          { status: 502 },
        );
      }
      const scope = deps.userScope(session);
      const { accountId } = await saveAccount(scope, {
        provider,
        address,
        credential: { type: "password", password },
        credentialKey: mail.auth.credentialKey,
        now: deps.now(),
      });
      deps.runAfter(() => checkAccount(scope, accountId, mail));
      return assistantJson({ accountId }, { status: 201 });
    };
  }

  return {
    connectIcloud: connectWithPassword("icloud"),
    /** Gmail with an app-specific password instead of OAuth, for when Google ends OAuth access for an unverified app. */
    connectGmail: connectWithPassword("gmail"),

    /** Removes an account and its stored login from the app. The user's mailbox at the provider is not touched. */
    remove: async (request: Request, accountId: string): Promise<Response> => {
      const session = await guardRequest(deps, request, { write: true });
      if (session instanceof Response) return session;
      if (!z.uuid().safeParse(accountId).success) {
        return assistantJson({ error: "not-found" }, { status: 404 });
      }
      const removed = await deps
        .userScope(session)
        .db.delete(mailAccounts)
        .where(ownAccount(session.userId, accountId))
        .returning({ id: mailAccounts.id });
      return removed.length > 0
        ? assistantNoContent()
        : assistantJson({ error: "not-found" }, { status: 404 });
    },

    /** Logs in to one account now and reads its folders. This also works for an account in status `reconnect`. */
    checkNow: async (
      request: Request,
      accountId: string,
    ): Promise<Response> => {
      const session = await guardRequest(deps, request, { write: true });
      if (session instanceof Response) return session;
      const mail = deps.getMailDeps();
      if (!mail)
        return assistantJson({ error: "not-configured" }, { status: 503 });
      if (!z.uuid().safeParse(accountId).success) {
        return assistantJson({ error: "not-found" }, { status: 404 });
      }
      const result = await checkAccount(
        deps.userScope(session),
        accountId,
        mail,
      );
      if (!result) {
        return assistantJson({ error: "not-found" }, { status: 404 });
      }
      return assistantJson(result);
    },
  };
}
