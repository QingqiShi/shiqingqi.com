function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Reads a stored message that names things as the app did before `ask_user`
 * and `denied`: a tool call or result of `ask_person` is one of `ask_user`,
 * and a change event that was `refused` is `denied`. Any other message is
 * not changed.
 */
export function upgradeStoredMessage(message: unknown): unknown {
  if (!isRecord(message)) return message;
  if (message["type"] === "change" && message["decision"] === "refused") {
    return { ...message, decision: "denied" };
  }
  const content = message["content"];
  if (!Array.isArray(content)) return message;
  return {
    ...message,
    content: content.map((part: unknown) =>
      isRecord(part) && part["toolName"] === "ask_person"
        ? { ...part, toolName: "ask_user" }
        : part,
    ),
  };
}
