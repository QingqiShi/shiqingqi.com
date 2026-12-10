import { ToolDenied } from "#src/assistant/agent/agent-tool.ts";
import type {
  FetchedMessage,
  ImapSession,
  MailSearch,
} from "#src/assistant/mail/imap/types.ts";
import { parseMailSafely } from "#src/assistant/mail/parse/parse-mail.ts";

const SEEN = "\\Seen";
/** The number of bytes that `list_mail` fetches. The id of a mail without a Message-ID is made from them. */
const HEADER_BYTES = 16 * 1024;
const FETCH_BATCH = 500;

function denyWrite() {
  return Promise.reject(
    new ToolDenied("A report preview changes nothing on the mail server."),
  );
}

/**
 * A session for a report preview. It shows as unread the mail that a real
 * report marked as read (`markedRead`, by Message-ID), as that report saw it.
 * It refuses every write to the server, so a bug in a preview cannot change
 * mail.
 */
export function previewImapSession(
  session: ImapSession,
  markedRead: ReadonlySet<string>,
): ImapSession {
  const isMarked = async (message: FetchedMessage) =>
    message.flags.includes(SEEN) &&
    markedRead.has((await parseMailSafely(message)).messageId);

  let openPath = "";
  const markedUidsBySearch = new Map<string, number[]>();

  /** The marked mail in the open folder that the search finds. Paging repeats a search, so the result is cached to avoid fetching twice. */
  const markedUids = async (range: Omit<MailSearch, "seen">) => {
    const key = JSON.stringify([openPath, range]);
    const known = markedUidsBySearch.get(key);
    if (known) return known;
    const seen = await session.searchUids({ ...range, seen: true });
    const marked: number[] = [];
    for (let start = 0; start < seen.length; start += FETCH_BATCH) {
      const fetched = await session.fetchMessages(
        seen.slice(start, start + FETCH_BATCH),
        HEADER_BYTES,
      );
      for (const message of fetched) {
        if (await isMarked(message)) marked.push(message.uid);
      }
    }
    markedUidsBySearch.set(key, marked);
    return marked;
  };

  return {
    listFolders: () => session.listFolders(),
    createFolder: denyWrite,
    renameFolder: denyWrite,
    deleteEmptyFolder: denyWrite,
    supportsMove: () => session.supportsMove(),
    openFolder: async (path, options) => {
      if (options?.write) return denyWrite();
      const opened = await session.openFolder(path, options);
      openPath = path;
      return opened;
    },
    searchUids: async (criteria) => {
      const { seen, ...range } = criteria;
      const found = await session.searchUids(criteria);
      if (seen !== false || markedRead.size === 0) return found;
      const marked = await markedUids(range);
      return [...new Set([...found, ...marked])].sort((a, b) => a - b);
    },
    fetchMessages: async (uids, maxBytes) => {
      const fetched = await session.fetchMessages(uids, maxBytes);
      return Promise.all(
        fetched.map(async (message) =>
          (await isMarked(message))
            ? {
                ...message,
                flags: message.flags.filter((flag) => flag !== SEEN),
              }
            : message,
        ),
      );
    },
    addFlags: denyWrite,
    removeFlags: denyWrite,
    moveMessages: denyWrite,
    isUsable: () => session.isUsable(),
    close: () => session.close(),
  };
}
