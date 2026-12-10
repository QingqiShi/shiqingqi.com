import { isSyntheticMessageId } from "#src/assistant/mail/parse/parse-mail.ts";

const MESSAGE_ID = /^<[^<>\s]+>$/;

/**
 * The path of the page that shows a mail, without a locale. The path segment
 * is the Message-ID, angle brackets included, in base64url, because a
 * Message-ID can hold `/`, `%` and other characters that a path cannot carry
 * as they are. Null for a Message-ID that the app made, which no search on
 * the server finds.
 */
export function mailViewPath(accountId: string, messageId: string) {
  if (isSyntheticMessageId(messageId)) return null;
  return `/mail/${encodeURIComponent(accountId)}/${Buffer.from(messageId).toString("base64url")}`;
}

export function messageIdOfSegment(segment: string) {
  const messageId = Buffer.from(segment, "base64url").toString("utf8");
  return MESSAGE_ID.test(messageId) && !isSyntheticMessageId(messageId)
    ? messageId
    : null;
}
