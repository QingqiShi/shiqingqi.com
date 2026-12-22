import { simulateReadableStream } from "ai";
import { MockLanguageModelV3 } from "ai/test";
import { afterEach, expect, it, vi } from "vitest";
import { chat } from "./chat.ts";

const usage = {
  inputTokens: {
    total: 10,
    noCache: 10,
    cacheRead: undefined,
    cacheWrite: undefined,
  },
  outputTokens: { total: 10, text: 10, reasoning: undefined },
};

afterEach(() => {
  vi.unstubAllEnvs();
});

it("puts one cache breakpoint in the history of each step, on its last message", async () => {
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
  let step = 0;
  const model = new MockLanguageModelV3({
    provider: "anthropic",
    doStream: () => {
      step++;
      return Promise.resolve({
        stream: simulateReadableStream({
          chunks: [
            {
              type: "tool-call" as const,
              toolCallId: `call-${String(step)}`,
              toolName: "classify_mood",
              input: JSON.stringify({ mood: "neutral" }),
            },
            {
              type: "finish" as const,
              usage,
              finishReason: { unified: "tool-calls" as const, raw: "tool_use" },
            },
          ],
        }),
      });
    },
  });

  const result = await chat({
    messages: [
      { id: "1", role: "user", parts: [{ type: "text", text: "hello" }] },
    ],
    locale: "en",
    model,
  });
  await result.consumeStream();

  const marked = model.doStreamCalls.map(({ prompt }) => {
    const history = prompt.filter(({ role }) => role !== "system");
    return history.flatMap(({ providerOptions }, index) =>
      providerOptions?.anthropic.cacheControl
        ? [index - history.length + 1]
        : [],
    );
  });
  expect(marked.length).toBeGreaterThan(4);
  expect(marked).toEqual(marked.map(() => [0]));
});
