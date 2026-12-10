import type {
  FetchedMessage,
  MailFolder,
  ImapSession,
} from "#src/assistant/mail/imap/types.ts";
import {
  isSyntheticMessageId,
  parseMailSafely,
} from "#src/assistant/mail/parse/parse-mail.ts";

const HEADER_BYTES = 16 * 1024;

/** Folders that list mail that is also in other folders. A mail found there is in a better folder too, so they rank last. */
const VIRTUAL = new Set(["\\All", "\\Flagged", "\\Important"]);

/**
 * The UID of the mail with `messageId` in the open folder. It looks at
 * `hintUids` first, then searches the Message-ID header. A header search also
 * matches part of a header, so it reads each candidate and counts only the
 * same Message-ID. Null when the folder does not hold the mail.
 */
export async function uidWithMessageId(
  session: ImapSession,
  messageId: string,
  hintUids: readonly number[] = [],
): Promise<number | null> {
  const candidates = [...hintUids];
  if (!isSyntheticMessageId(messageId)) {
    candidates.push(...(await session.searchUids({ messageId })));
  }
  for (const uid of new Set(candidates)) {
    const message = (await session.fetchMessages([uid], HEADER_BYTES)).at(0);
    if (!message) continue;
    if ((await parseMailSafely(message)).messageId === messageId) return uid;
  }
  return null;
}

function searchRank(folder: MailFolder, likely: string | null) {
  if (folder.path === likely) return 0;
  if (folder.path.toUpperCase() === "INBOX") return 1;
  if (folder.specialUse === null) return 2;
  if (!VIRTUAL.has(folder.specialUse)) return 3;
  return 4;
}

/**
 * Finds the mail with `messageId` in any selectable folder, starting with
 * `likely`, then INBOX, and trying the `VIRTUAL` folders last. It opens each
 * folder read-only and fetches with BODY.PEEK, so the mail stays unread. Null
 * when no folder holds the mail.
 */
export async function findMailAnywhere(
  session: ImapSession,
  messageId: string,
  { maxBytes, likely = null }: { maxBytes: number; likely?: string | null },
): Promise<{ folder: MailFolder; message: FetchedMessage } | null> {
  if (isSyntheticMessageId(messageId)) return null;
  const folders = (await session.listFolders())
    .filter((folder) => folder.selectable)
    .map((folder) => ({ folder, rank: searchRank(folder, likely) }))
    .sort((a, b) => a.rank - b.rank)
    .map(({ folder }) => folder);
  for (const folder of folders) {
    await session.openFolder(folder.path);
    const uid = await uidWithMessageId(session, messageId);
    if (uid === null) continue;
    const message = (await session.fetchMessages([uid], maxBytes)).at(0);
    if (message) return { folder, message };
  }
  return null;
}
