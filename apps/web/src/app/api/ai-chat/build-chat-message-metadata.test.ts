import { describe, expect, it, vi } from "vitest";
import { buildChatMessageMetadata } from "./build-chat-message-metadata";

const CONVERSATION_ID = "a0000000-0000-4000-8000-000000000001";

describe("buildChatMessageMetadata", () => {
  it("emits mood metadata for valid classify_mood tool calls", () => {
    const result = buildChatMessageMetadata(
      {
        type: "tool-call",
        toolName: "classify_mood",
        toolCallId: "call-1",
        input: { mood: "tense" },
      },
      CONVERSATION_ID,
    );
    expect(result).toEqual({ mood: "tense" });
  });

  it("swallows invalid classify_mood payloads and warns", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const result = buildChatMessageMetadata(
      {
        type: "tool-call",
        toolName: "classify_mood",
        toolCallId: "call-2",
        input: { mood: "spicy" },
      },
      CONVERSATION_ID,
    );
    expect(result).toBeUndefined();
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it("emits input tokens and conversationId on finish-step", () => {
    const result = buildChatMessageMetadata(
      {
        type: "finish-step",
        response: { id: "r1", timestamp: new Date(), modelId: "m" },
        usage: {
          inputTokens: 1234,
          outputTokens: 56,
          totalTokens: 1290,
          inputTokenDetails: {
            noCacheTokens: undefined,
            cacheReadTokens: undefined,
            cacheWriteTokens: undefined,
          },
          outputTokenDetails: {
            textTokens: undefined,
            reasoningTokens: undefined,
          },
        },
        performance: {
          effectiveOutputTokensPerSecond: 0,
          outputTokensPerSecond: undefined,
          inputTokensPerSecond: undefined,
          effectiveTotalTokensPerSecond: 0,
          stepTimeMs: 0,
          responseTimeMs: 0,
          toolExecutionMs: {},
          timeToFirstOutputMs: undefined,
        },
        finishReason: "stop",
        rawFinishReason: undefined,
        providerMetadata: undefined,
      },
      CONVERSATION_ID,
    );
    expect(result).toEqual({
      inputTokens: 1234,
      conversationId: CONVERSATION_ID,
    });
  });
});
