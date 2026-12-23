import type { SupportedLocale } from "@tuja/i18n/types";

/** A text longer than this that the user pastes or sends becomes a text file of the message, as the files that they attach. */
export const LONG_PASTE_CHARS = 2000;
export const MAX_ATTACHMENTS = 4;
export const MAX_PDF_BYTES = 3 * 1024 * 1024;
/** All files of one message together, under the server's limit for one request. */
export const MAX_TOTAL_BYTES = 4 * 1024 * 1024;
export const MAX_NAME_CHARS = 80;

export type AttachmentKind = "image" | "pdf" | "text";

/** The name of a long text that became a file, in the user's language. */
export const PASTED_TEXT_NAMES = {
  en: "Pasted text",
  zh: "粘贴的文字",
} as const satisfies Record<SupportedLocale, string>;

/** What a message row keeps of one of its files. The bytes are in `assistant_files`. */
export interface AttachmentFileInfo {
  name: string;
  kind: AttachmentKind;
  /** The row of the file. A message from before the app stored files has none. */
  id?: string;
  /** The row of what the message shows of the file, when that is not the whole file: a smaller copy of a large image, or the start of a long text. */
  shownId?: string;
  /** Whether the message holds the file or a part of it. False for a long PDF. */
  inMessage?: boolean;
  /** For a PDF. */
  pages?: number;
  /** For a text. */
  chars?: number;
  /** For an image, in pixels, as it is seen upright. */
  width?: number;
  height?: number;
}

/** What a message row keeps of its attachments. */
export interface StoredAttachments {
  files: AttachmentFileInfo[];
}

/** Why the attachments of a message are denied. */
export type AttachmentDenied =
  | "too_many_attachments"
  | "attachment_too_large"
  | "attachment_type"
  /** A file cannot be opened, such as a PDF with a password or a broken image. */
  | "attachment_unreadable";

/** Checks the limits of a message's attachments; null when they fit. */
export function checkAttachments(
  files: readonly { kind: AttachmentKind; size: number }[],
): AttachmentDenied | null {
  if (files.length > MAX_ATTACHMENTS) return "too_many_attachments";
  let total = 0;
  for (const file of files) {
    if (file.kind === "pdf" && file.size > MAX_PDF_BYTES) {
      return "attachment_too_large";
    }
    total += file.size;
  }
  return total > MAX_TOTAL_BYTES ? "attachment_too_large" : null;
}

/** Cuts the text to at most `max` UTF-16 units, without splitting a surrogate pair. */
export function capChars(text: string, max: number): string {
  const capped = text.slice(0, max);
  return /[\uD800-\uDBFF]$/.test(capped) ? capped.slice(0, -1) : capped;
}

/**
 * A file name that is safe to show and to give to the model: one line, no
 * `<`, `>` or quote marks, and short.
 */
export function cleanName(name: string): string {
  const line = name
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}<>"`]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return capChars(line, MAX_NAME_CHARS).trim() || "File";
}

/**
 * Makes the names of a message's files different from each other and from
 * the names that the conversation already has, by adding (2), (3) and so on
 * to repeats, so that one name is one file.
 */
export function uniqueNames(
  names: readonly string[],
  taken: Iterable<string> = [],
): string[] {
  const used = new Set(taken);
  return names.map((raw) => {
    const name = cleanName(raw);
    let candidate = name;
    for (let n = 2; used.has(candidate); n += 1) {
      candidate = `${name} (${String(n)})`;
    }
    used.add(candidate);
    return candidate;
  });
}
