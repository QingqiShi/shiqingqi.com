import { z } from "zod";
import { MOOD_VALUES } from "#src/movie-database/chat/tools/classify-mood-tool.ts";

export const chatMessageMetadataSchema = z.object({
  inputTokens: z.number().optional(),
  conversationId: z.string().optional(),
  /** Stored on messages saved before `conversationId` replaced it. */
  sessionId: z.string().optional(),
  mood: z.enum(MOOD_VALUES).optional(),
});
