import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";

/**
 * The tokens in the agent's context window as one of its own responses read
 * them: the input, read from the cache or not. This is the figure that
 * `/context` gives. Undefined for any other message, for a subagent's
 * response, and for a response that read nothing, such as one that the
 * agent process made up after an API error.
 */
export function contextTokens(
  message: SDKMessage,
): { response: string; tokens: number } | undefined {
  if (message.type !== "assistant" || message.parent_tool_use_id !== null) {
    return undefined;
  }
  const { id, usage } = message.message;
  const tokens =
    usage.input_tokens +
    (usage.cache_read_input_tokens ?? 0) +
    (usage.cache_creation_input_tokens ?? 0);
  return tokens === 0 ? undefined : { response: id, tokens };
}
