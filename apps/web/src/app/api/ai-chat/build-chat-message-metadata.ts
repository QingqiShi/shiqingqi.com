import type { TextStreamPart, ToolSet } from "ai";
import { classifyMoodInputSchema } from "#src/movie-database/chat/tools/classify-mood-tool.ts";
import type { ChatMessageMetadata } from "#src/movie-database/chat/types.ts";

export function buildChatMessageMetadata(
  part: TextStreamPart<ToolSet>,
  conversationId: string,
): ChatMessageMetadata | undefined {
  if (part.type === "tool-call" && part.toolName === "classify_mood") {
    const parsed = classifyMoodInputSchema.safeParse(part.input);
    if (parsed.success) {
      return { mood: parsed.data.mood };
    }
    console.warn("classify_mood tool-call payload failed validation", {
      toolCallId: part.toolCallId,
    });
    return undefined;
  }
  if (part.type === "finish-step") {
    return { inputTokens: part.usage.inputTokens, conversationId };
  }
  return undefined;
}
