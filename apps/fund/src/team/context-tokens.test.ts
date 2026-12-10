import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { expect, it } from "vitest";
import { contextTokens } from "./context-tokens.ts";

function response(
  usage: Record<string, number>,
  parent: string | null = null,
): SDKMessage {
  return JSON.parse(
    JSON.stringify({
      type: "assistant",
      parent_tool_use_id: parent,
      message: { id: "msg_1", usage },
    }),
  ) as SDKMessage;
}

it("counts every input token of the agent's own response, cached or not, and nothing else", () => {
  expect(
    contextTokens(
      response({
        input_tokens: 2,
        cache_read_input_tokens: 2_547,
        cache_creation_input_tokens: 402,
        output_tokens: 16,
      }),
    ),
  ).toEqual({ response: "msg_1", tokens: 2_951 });
  expect(
    contextTokens(response({ input_tokens: 500 }, "toolu_1")),
  ).toBeUndefined();
  expect(
    contextTokens(
      response({
        input_tokens: 0,
        cache_read_input_tokens: 0,
        cache_creation_input_tokens: 0,
      }),
    ),
  ).toBeUndefined();
});
