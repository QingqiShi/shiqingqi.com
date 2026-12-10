import type { NextRequest } from "next/server";
import { z } from "zod";
import { conversationIdSchema } from "#src/movie-database/chat/conversation/conversation-id-schema.ts";
import { loadConversation } from "#src/movie-database/chat/conversation/load-conversation.ts";

const bodySchema = z.object({ conversationId: conversationIdSchema });

export async function POST(request: NextRequest) {
  try {
    const body: unknown = await request.json();
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) {
      return Response.json(
        { error: "Missing or invalid conversationId" },
        { status: 400 },
      );
    }

    const messages = await loadConversation(parsed.data.conversationId);
    if (!messages) {
      return Response.json(
        { error: "conversation-not-found" },
        { status: 404 },
      );
    }

    return Response.json({
      messages,
      conversationId: parsed.data.conversationId,
    });
  } catch (error) {
    if (error instanceof SyntaxError) {
      return Response.json({ error: "Invalid request body" }, { status: 400 });
    }
    console.error("AI Chat conversation POST error:", error);
    return Response.json({ error: "Internal server error" }, { status: 500 });
  }
}
