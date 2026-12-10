import type { UIMessage } from "ai";
import { z } from "zod";
import { isUIMessage } from "./is-ui-message";

const localeField = { locale: z.enum(["en", "zh"]).default("en") };

export const conversationChatInputSchema = z.discriminatedUnion("trigger", [
  z.object({
    conversationId: z.uuid().optional(),
    ...localeField,
    trigger: z.literal("submit-message"),
    message: z.custom<UIMessage>(isUIMessage),
  }),
  z.object({
    conversationId: z.uuid(),
    ...localeField,
    trigger: z.literal("regenerate-message"),
  }),
]);
