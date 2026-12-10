import { mailViewPath } from "#src/assistant/mail/view/mail-view-path.ts";
import { BASE_URL } from "#src/constants.ts";
import type { MailHandles } from "../mail/mail-handles.ts";
import type { RunMailAccounts } from "../mail/run-mail-accounts.ts";
import type { SourceMail } from "./types.ts";

/**
 * The mail that a run id such as `m12` stands for. Throws a denial when the
 * run does not know the id. Other apps show the event, so its link is the full
 * URL of the app's mail page.
 */
export function sourceMailOf(
  mailAccounts: Pick<RunMailAccounts, "accounts">,
  handles: MailHandles,
  id: string,
): SourceMail {
  const ref = handles.get(id);
  const account = mailAccounts.accounts.find(
    (entry) => entry.key === ref.accountKey,
  );
  const path = account ? mailViewPath(account.id, ref.messageId) : null;
  return {
    messageId: ref.messageId,
    subject: ref.subject,
    sender: ref.sender,
    href: path ? `${BASE_URL}${path}` : null,
  };
}
