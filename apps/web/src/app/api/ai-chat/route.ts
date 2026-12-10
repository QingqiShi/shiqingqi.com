import type { UIMessage } from "ai";
import {
  createUIMessageStream,
  createUIMessageStreamResponse,
  toUIMessageStream,
} from "ai";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { chat } from "#src/movie-database/chat/chat.ts";
import { generateConversationId } from "#src/movie-database/chat/conversation/generate-conversation-id.ts";
import { loadConversation } from "#src/movie-database/chat/conversation/load-conversation.ts";
import { saveConversation } from "#src/movie-database/chat/conversation/save-conversation.ts";
import { conversationChatInputSchema } from "#src/movie-database/chat/conversation-chat-input-schema.ts";
import { buildChatMessageMetadata } from "./build-chat-message-metadata";

export async function POST(request: NextRequest) {
  try {
    const body: unknown = await request.json();
    const input = conversationChatInputSchema.parse(body);

    let conversationId: string;
    let messages: UIMessage[];

    if (input.trigger === "submit-message") {
      // Only user messages may be submitted from the client.
      // Accepting other roles (e.g. "assistant") would let a malicious
      // client inject fake responses or tool-call results into the
      // conversation history.
      if (input.message.role !== "user") {
        return Response.json(
          { success: false, error: "Invalid request body" },
          { status: 400 },
        );
      }

      if (input.conversationId) {
        const stored = await loadConversation(input.conversationId);
        if (!stored) {
          return Response.json(
            { error: "conversation-not-found" },
            { status: 404 },
          );
        }
        conversationId = input.conversationId;
        messages = [...stored, input.message];
      } else {
        conversationId = generateConversationId();
        messages = [input.message];
      }
    } else {
      const stored = await loadConversation(input.conversationId);
      if (!stored) {
        return Response.json(
          { error: "conversation-not-found" },
          { status: 404 },
        );
      }
      conversationId = input.conversationId;
      const lastUserIndex = stored.findLastIndex((m) => m.role === "user");
      messages =
        lastUserIndex >= 0 ? stored.slice(0, lastUserIndex + 1) : stored;
    }

    // Pre-stream checkpoint: save user messages while LLM initializes
    const [, result] = await Promise.all([
      saveConversation(conversationId, messages),
      chat({
        messages,
        locale: input.locale,
        countryCode: request.headers.get("x-vercel-ip-country") ?? undefined,
      }),
    ]);

    let finishedMessages: UIMessage[] | undefined;

    const stream = createUIMessageStream({
      execute: async ({ writer }) => {
        const innerStream = toUIMessageStream({
          stream: result.stream,
          originalMessages: messages,
          messageMetadata: ({ part }) =>
            buildChatMessageMetadata(part, conversationId),
          onEnd: ({ messages: updatedMessages }) => {
            finishedMessages = updatedMessages;
          },
        });

        const reader = innerStream.getReader();
        try {
          let chunk = await reader.read();
          while (!chunk.done) {
            writer.write(chunk.value);
            chunk = await reader.read();
          }
        } catch (error) {
          console.error("AI Chat inner stream error:", error);
          writer.write({
            type: "error",
            errorText: "Stream error",
          });
          return;
        }

        if (finishedMessages) {
          try {
            await saveConversation(conversationId, finishedMessages);
          } catch (error) {
            console.error(
              "Failed to save conversation messages on finish:",
              error,
            );
            writer.write({
              type: "error",
              errorText: "Failed to save conversation",
            });
          }
        }
      },
      onError: (error) => {
        console.error("AI Chat stream error:", error);
        return "Internal server error";
      },
    });

    return createUIMessageStreamResponse({ stream });
  } catch (error) {
    if (error instanceof z.ZodError || error instanceof SyntaxError) {
      return Response.json(
        { success: false, error: "Invalid request body" },
        { status: 400 },
      );
    }
    console.error("AI Chat POST error:", error);
    return Response.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}
