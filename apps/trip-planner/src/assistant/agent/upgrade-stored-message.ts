function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Upgrades a message that was stored under the old names. A tool call or
 * result for `ask_person` becomes one for `ask_user`, and a change event with
 * the decision `refused` becomes `denied`. Any other message is returned
 * unchanged.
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
