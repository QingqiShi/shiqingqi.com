import type { FetchedMessage } from "#src/assistant/mail/imap/types.ts";
import { isSyntheticMessageId } from "#src/assistant/mail/parse/parse-mail.ts";
import { ToolDenied } from "../agent-tool.ts";
import type { MailHandles, MailRef } from "./mail-handles.ts";
import type { HeldMailAccount, RunMailAccounts } from "./run-mail-accounts.ts";

export interface Located {
  id: string;
  ref: MailRef;
  uid: number;
  message: FetchedMessage;
}

export interface Skipped {
  id: string;
  why: string;
}

export interface FolderGroup {
  folder: string;
  items: { id: string; ref: MailRef }[];
}

/** Ids by account. An unknown id denies the whole call, before anything changes. */
export function byAccount(handles: MailHandles, ids: readonly string[]) {
  const accounts = new Map<string, string[]>();
  for (const id of new Set(ids)) {
    const { accountKey } = handles.get(id);
    accounts.set(accountKey, [...(accounts.get(accountKey) ?? []), id]);
  }
  return accounts;
}

/**
 * Groups the ids of one account by the folder that each mail is in now. The
 * tool holds the account while this runs, so it sees the moves that earlier
 * calls made. An id that has stopped working goes to `skipped`.
 */
function byFolder(
  handles: MailHandles,
  ids: readonly string[],
  skipped: Skipped[],
) {
  const groups = new Map<string, FolderGroup["items"]>();
  for (const id of ids) {
    let ref: MailRef;
    try {
      ref = handles.get(id);
    } catch (error) {
      if (!(error instanceof ToolDenied)) throw error;
      skipped.push({ id, why: error.message });
      continue;
    }
    groups.set(ref.folder, [...(groups.get(ref.folder) ?? []), { id, ref }]);
  }
  return [...groups].map(([folder, items]): FolderGroup => ({ folder, items }));
}

/**
 * Fetches each mail of one folder as it is now, up to `maxBytes`. The folder
 * must be open. When the UIDVALIDITY of a mail changed or its UID is unknown,
 * a search by Message-ID finds it again. When a mail is gone, its id is
 * forgotten.
 */
export async function locate(
  mailAccount: HeldMailAccount,
  handles: MailHandles,
  uidValidity: number,
  items: readonly { id: string; ref: MailRef }[],
  maxBytes = 1,
): Promise<{ located: Located[]; skipped: Skipped[] }> {
  const skipped: Skipped[] = [];
  const candidates: { id: string; ref: MailRef; uid: number }[] = [];
  for (const { id, ref } of items) {
    if (ref.uid !== null && ref.uidValidity === uidValidity) {
      candidates.push({ id, ref, uid: ref.uid });
      continue;
    }
    const found = isSyntheticMessageId(ref.messageId)
      ? []
      : await mailAccount.session.searchUids({ messageId: ref.messageId });
    if (found.length !== 1) {
      const why = `it is no longer where the run saw it in "${ref.folder}". List the folder again.`;
      handles.forget(id, why);
      skipped.push({ id, why });
      continue;
    }
    handles.update(id, { uid: found[0], uidValidity });
    candidates.push({ id, ref: handles.get(id), uid: found[0] });
  }
  const fetched = await mailAccount.session.fetchMessages(
    candidates.map(({ uid }) => uid),
    maxBytes,
  );
  const byUid = new Map(fetched.map((message) => [message.uid, message]));
  const located: Located[] = [];
  for (const candidate of candidates) {
    const message = byUid.get(candidate.uid);
    if (!message) {
      const why = `it is no longer in "${candidate.ref.folder}"; the user may have moved it.`;
      handles.forget(candidate.id, why);
      skipped.push({ id: candidate.id, why });
      continue;
    }
    located.push({ ...candidate, message });
  }
  return { located, skipped };
}

/**
 * Runs `task` on the mail of each folder that the ids name, while the tool
 * holds the account. `check` runs on every folder of an account before `task`
 * runs on any of them, so a denial comes before that account changes.
 */
export async function eachFolder(
  {
    mailAccounts,
    handles,
  }: { mailAccounts: RunMailAccounts; handles: MailHandles },
  ids: readonly string[],
  skipped: Skipped[],
  task: (mailAccount: HeldMailAccount, group: FolderGroup) => Promise<void>,
  check?: (mailAccount: HeldMailAccount, group: FolderGroup) => void,
) {
  for (const [key, accountIds] of byAccount(handles, ids)) {
    await mailAccounts.use(key, async (mailAccount) => {
      const groups = byFolder(handles, accountIds, skipped);
      if (check) for (const group of groups) check(mailAccount, group);
      for (const group of groups) await task(mailAccount, group);
    });
  }
}

/** The number of mails in a call, and the subject and sender of the first one. Throws a denial when the first id is unknown. */
export function mailsOf(handles: MailHandles, ids: readonly string[]) {
  const { subject, sender } = handles.get(ids[0]);
  return { count: new Set(ids).size, subject, sender };
}
