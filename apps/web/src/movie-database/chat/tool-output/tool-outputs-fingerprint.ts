import { isToolUIPart, type UIMessage } from "ai";

// Returns a string that identifies the tool outputs that have arrived in a
// conversation. It stays the same while text streams in, even though the
// message and array references change. It changes when a tool output arrives,
// and when the messages are replaced by a different set (for example by
// continueConversation or regenerate). It serves as a memoization key, so the
// tool outputs themselves are never compared deeply.
export function toolOutputsFingerprint(
  messages: ReadonlyArray<UIMessage>,
): string {
  let fingerprint = "";
  for (const message of messages) {
    for (const part of message.parts) {
      if (!isToolUIPart(part)) continue;
      if (part.state !== "output-available") continue;
      fingerprint += `${part.toolCallId}|`;
    }
  }
  return fingerprint;
}
