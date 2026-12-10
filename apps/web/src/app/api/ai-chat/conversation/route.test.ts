import type { UIMessage } from "ai";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockStore = new Map<string, UIMessage[]>();

vi.mock("#src/movie-database/chat/conversation/load-conversation.ts", () => ({
  loadConversation: vi.fn((conversationId: string) => {
    return mockStore.get(conversationId) ?? null;
  }),
}));

import { POST } from "./route";

function conversationRequest(body: unknown) {
  return new NextRequest("http://localhost:3000/api/ai-chat/conversation", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/ai-chat/conversation", () => {
  beforeEach(async () => {
    mockStore.clear();
    const { loadConversation } =
      await import("#src/movie-database/chat/conversation/load-conversation.ts");
    vi.mocked(loadConversation).mockImplementation((conversationId: string) => {
      return Promise.resolve(mockStore.get(conversationId) ?? null);
    });
  });

  it("returns messages for valid conversationId", async () => {
    const storedMessages: UIMessage[] = [
      {
        id: "msg-1",
        role: "user",
        parts: [{ type: "text", text: "hello" }],
      },
    ];
    mockStore.set("a0000000-0000-4000-8000-000000000001", storedMessages);

    const response = await POST(
      conversationRequest({
        conversationId: "a0000000-0000-4000-8000-000000000001",
      }),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      messages: storedMessages,
      conversationId: "a0000000-0000-4000-8000-000000000001",
    });
  });

  it("returns 404 for missing conversation", async () => {
    const response = await POST(
      conversationRequest({
        conversationId: "a0000000-0000-4000-8000-000000000001",
      }),
    );

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "conversation-not-found" });
  });

  it("returns 400 when conversationId is invalid", async () => {
    const response = await POST(
      conversationRequest({ conversationId: "not-a-uuid" }),
    );
    expect(response.status).toBe(400);
  });
});
