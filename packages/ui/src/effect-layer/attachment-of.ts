import { bandedAttachment } from "./banded-attachment.ts";
import {
  type AttachmentKey,
  isViewportAttachment,
} from "./resolve-attachment.ts";
import type { Attachment } from "./types.ts";
import { viewportAttachment } from "./viewport-attachment.ts";

/**
 * The attachment that `key` names: the banded attachment of the page or of a
 * Scroll region, or the viewport attachment from its top or its bottom edge.
 *
 * @internal
 */
export function attachmentOf(key: AttachmentKey): Attachment {
  return isViewportAttachment(key)
    ? viewportAttachment(key)
    : bandedAttachment(key);
}
