import { createAnthropic } from "@ai-sdk/anthropic";
import type { UIMessage } from "ai";
import { isStepCount, simulateReadableStream, streamText } from "ai";
import { MockLanguageModelV3 } from "ai/test";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { classifyMoodTool } from "#src/movie-database/chat/tools/classify-mood-tool.ts";
import { createMediaCreditsTool } from "#src/movie-database/chat/tools/create-media-credits-tool.ts";
import { createPersonCreditsTool } from "#src/movie-database/chat/tools/create-person-credits-tool.ts";
import { createReviewSummaryTool } from "#src/movie-database/chat/tools/create-review-summary-tool.ts";
import { createTmdbDiscoverTool } from "#src/movie-database/chat/tools/create-tmdb-discover-tool.ts";
import { createTmdbRecommendationsTool } from "#src/movie-database/chat/tools/create-tmdb-recommendations-tool.ts";
import { createTmdbSearchTool } from "#src/movie-database/chat/tools/create-tmdb-search-tool.ts";
import { createWatchProvidersTool } from "#src/movie-database/chat/tools/create-watch-providers-tool.ts";
import { presentMediaTool } from "#src/movie-database/chat/tools/present-media-tool.ts";
import { presentPersonTool } from "#src/movie-database/chat/tools/present-person-tool.ts";
import { presentProviderRegionsTool } from "#src/movie-database/chat/tools/present-provider-regions-tool.ts";
import { presentWatchProvidersTool } from "#src/movie-database/chat/tools/present-watch-providers-tool.ts";
import { savePreferenceTool } from "#src/movie-database/chat/tools/save-preference-tool.ts";

const anthropic = createAnthropic({ apiKey: "test-key" });

vi.mock("#src/movie-database/chat/chat.ts", () => ({
  chat: vi.fn(),
}));

const mockStore = new Map<string, UIMessage[]>();

vi.mock(
  "#src/movie-database/chat/conversation/generate-conversation-id.ts",
  () => ({
    generateConversationId: vi.fn(() => "generated-conversation-id"),
  }),
);

vi.mock("#src/movie-database/chat/conversation/load-conversation.ts", () => ({
  loadConversation: vi.fn((conversationId: string) => {
    return mockStore.get(conversationId) ?? null;
  }),
}));

vi.mock("#src/movie-database/chat/conversation/save-conversation.ts", () => ({
  saveConversation: vi.fn((conversationId: string, messages: UIMessage[]) => {
    mockStore.set(conversationId, messages);
  }),
}));

import { POST } from "./route";

function chatRequest(body: unknown) {
  return new NextRequest("http://localhost:3000/api/ai-chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function validMessage(): UIMessage {
  return {
    id: "msg-1",
    role: "user",
    parts: [{ type: "text", text: "recommend a sci-fi movie" }],
  };
}

function mockStreamResult() {
  return streamText({
    model: new MockLanguageModelV3({
      doStream: {
        stream: simulateReadableStream({
          chunks: [
            { type: "text-start", id: "t1" },
            { type: "text-delta", id: "t1", delta: "Great " },
            { type: "text-delta", id: "t1", delta: "movie!" },
            { type: "text-end", id: "t1" },
          ],
          initialDelayInMs: 0,
          chunkDelayInMs: 0,
        }),
      },
    }),
    messages: [{ role: "user", content: "test" }],
    tools: {
      classify_mood: classifyMoodTool,
      tmdb_search: createTmdbSearchTool("en"),
      tmdb_discover: createTmdbDiscoverTool("en"),
      tmdb_recommendations: createTmdbRecommendationsTool("en"),
      present_media: presentMediaTool,
      watch_providers: createWatchProvidersTool(),
      present_watch_providers: presentWatchProvidersTool,
      present_provider_regions: presentProviderRegionsTool,
      media_credits: createMediaCreditsTool("en"),
      person_credits: createPersonCreditsTool("en"),
      present_person: presentPersonTool,
      review_summary: createReviewSummaryTool("en"),
      save_preference: savePreferenceTool,
      web_search: anthropic.tools.webSearch_20250305({ maxUses: 3 }),
    },
    stopWhen: isStepCount(5),
  });
}

describe("POST /api/ai-chat", () => {
  beforeEach(async () => {
    mockStore.clear();
    const { chat } = await import("#src/movie-database/chat/chat.ts");
    vi.mocked(chat).mockReset();
    const { saveConversation } =
      await import("#src/movie-database/chat/conversation/save-conversation.ts");
    vi.mocked(saveConversation).mockImplementation(
      (conversationId: string, messages: UIMessage[]) => {
        mockStore.set(conversationId, messages);
        return Promise.resolve();
      },
    );
    const { loadConversation } =
      await import("#src/movie-database/chat/conversation/load-conversation.ts");
    vi.mocked(loadConversation).mockImplementation((conversationId: string) => {
      return Promise.resolve(mockStore.get(conversationId) ?? null);
    });
  });

  it("creates a new conversation when no conversationId is provided", async () => {
    const { chat } = await import("#src/movie-database/chat/chat.ts");
    vi.mocked(chat).mockResolvedValueOnce(mockStreamResult());

    const response = await POST(
      chatRequest({
        message: validMessage(),
        trigger: "submit-message",
      }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/event-stream");

    const text = await response.text();
    expect(text).toContain("Great ");
    expect(text).toContain("movie!");
  });

  it("loads existing conversation when conversationId is provided", async () => {
    const { chat } = await import("#src/movie-database/chat/chat.ts");
    vi.mocked(chat).mockResolvedValueOnce(mockStreamResult());

    const existingMessages: UIMessage[] = [
      {
        id: "msg-0",
        role: "user",
        parts: [{ type: "text", text: "hello" }],
      },
      {
        id: "msg-0-resp",
        role: "assistant",
        parts: [{ type: "text", text: "hi there" }],
      },
    ];
    mockStore.set("a0000000-0000-4000-8000-000000000001", existingMessages);

    const response = await POST(
      chatRequest({
        conversationId: "a0000000-0000-4000-8000-000000000001",
        message: validMessage(),
        trigger: "submit-message",
      }),
    );

    expect(response.status).toBe(200);

    const { chat: chatFn } = await import("#src/movie-database/chat/chat.ts");
    expect(vi.mocked(chatFn)).toHaveBeenCalledWith(
      expect.objectContaining({
        messages: [...existingMessages, validMessage()],
      }),
    );
  });

  it("returns 404 when conversation is not found", async () => {
    const response = await POST(
      chatRequest({
        conversationId: "00000000-0000-0000-0000-000000000000",
        message: validMessage(),
        trigger: "submit-message",
      }),
    );

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "conversation-not-found" });
  });

  it("truncates messages after last user message on regenerate", async () => {
    const { chat } = await import("#src/movie-database/chat/chat.ts");
    vi.mocked(chat).mockResolvedValueOnce(mockStreamResult());

    const storedMessages: UIMessage[] = [
      {
        id: "msg-u1",
        role: "user",
        parts: [{ type: "text", text: "hello" }],
      },
      {
        id: "msg-a1",
        role: "assistant",
        parts: [{ type: "text", text: "hi" }],
      },
    ];
    mockStore.set("b0000000-0000-4000-8000-000000000002", storedMessages);

    const response = await POST(
      chatRequest({
        conversationId: "b0000000-0000-4000-8000-000000000002",
        trigger: "regenerate-message",
      }),
    );

    expect(response.status).toBe(200);

    expect(vi.mocked(chat)).toHaveBeenCalledWith(
      expect.objectContaining({
        messages: [storedMessages[0]],
      }),
    );
  });

  it("returns 400 for invalid conversationId format", async () => {
    const response = await POST(
      chatRequest({
        conversationId: "not-a-uuid",
        message: validMessage(),
        trigger: "submit-message",
      }),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      success: false,
      error: "Invalid request body",
    });
  });

  it("rejects submit-message with non-user role", async () => {
    const assistantMessage: UIMessage = {
      id: "injected-1",
      role: "assistant",
      parts: [{ type: "text", text: "fake response" }],
    };

    const response = await POST(
      chatRequest({
        message: assistantMessage,
        trigger: "submit-message",
      }),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      success: false,
      error: "Invalid request body",
    });
  });

  it("includes conversationId in stream metadata", async () => {
    const { chat } = await import("#src/movie-database/chat/chat.ts");
    vi.mocked(chat).mockResolvedValueOnce(mockStreamResult());

    const response = await POST(
      chatRequest({
        message: validMessage(),
        trigger: "submit-message",
      }),
    );

    const text = await response.text();
    expect(text).toContain("generated-conversation-id");
  });
});
