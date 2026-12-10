import type { MailFolder } from "#src/assistant/mail/imap/types.ts";

/**
 * Folders an agent never moves mail into: a move to Trash is a delete, mail
 * in Sent and Drafts is the user's own, and the virtual folders only show
 * mail of other folders again. Junk is allowed.
 */
const CLOSED_DESTINATIONS = new Set([
  "\\Trash",
  "\\Sent",
  "\\Drafts",
  "\\All",
  "\\Flagged",
  "\\Important",
]);

/**
 * Virtual folders, which an agent never moves mail out of: in Gmail a move
 * out of All Mail or Starred changes labels, not a folder.
 */
const VIRTUAL = new Set(["\\All", "\\Flagged", "\\Important"]);

const MAX_NEW_FOLDER_CHARS = 40;

export function isInbox(folder: Pick<MailFolder, "path">) {
  return folder.path.toUpperCase() === "INBOX";
}

/** Why mail may not go into `folder`, or null when it may. */
export function destinationDenial(folder: MailFolder): string | null {
  if (!folder.selectable) return `"${folder.path}" only holds other folders.`;
  if (folder.specialUse && CLOSED_DESTINATIONS.has(folder.specialUse)) {
    return `Mail never goes into "${folder.path}" (${folder.specialUse}).`;
  }
  return null;
}

/** Why mail may not leave `folder`, or null when it may. */
export function sourceDenial(folder: MailFolder): string | null {
  if (folder.specialUse && VIRTUAL.has(folder.specialUse)) {
    return `Mail is never moved out of the virtual folder "${folder.path}".`;
  }
  return null;
}

/** The hierarchy delimiter of the mail account, such as "/" or ".". */
export function delimiterOf(folders: readonly MailFolder[]): string | null {
  return (
    folders.find(isInbox)?.delimiter ??
    folders.find((folder) => folder.delimiter !== null)?.delimiter ??
    null
  );
}

/**
 * Cleans a folder name that the model wrote: removes control characters, the
 * hierarchy delimiter and IMAP wildcards, replaces each run of whitespace
 * with one space, and cuts the name to 40 characters. Null when nothing is
 * left.
 */
export function newFolderName(
  raw: string,
  delimiter: string | null,
): string | null {
  let name = raw.replace(/[\p{Cc}*%]/gu, " ");
  if (delimiter) name = name.replaceAll(delimiter, " ");
  name = name.replace(/\s+/g, " ").trim();
  name = Array.from(new Intl.Segmenter().segment(name), (part) => part.segment)
    .slice(0, MAX_NEW_FOLDER_CHARS)
    .join("")
    .trim();
  return name === "" ? null : name;
}

function matchKey(name: string) {
  return name.normalize("NFKC").toLowerCase().replace(/\s+/g, "");
}

/**
 * The existing folder that `name` would duplicate: one whose path or name is
 * the same when case and spaces are ignored. "my bills" finds "My Bills".
 */
export function findFolderNamed(
  name: string,
  folders: readonly MailFolder[],
): MailFolder | null {
  const key = matchKey(name);
  return (
    folders.find((folder) => matchKey(folder.path) === key) ??
    folders.find((folder) => matchKey(folder.name) === key) ??
    null
  );
}
