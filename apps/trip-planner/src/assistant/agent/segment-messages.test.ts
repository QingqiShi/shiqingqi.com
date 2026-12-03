import { expect, it } from "vitest";
import { segmentMessages } from "./segment-messages.ts";

it("drops a call of our own tools that the output limit cut before it ran", () => {
  const history = segmentMessages.forModel([
    {
      kind: "model",
      seq: 1,
      attachments: null,
      message: {
        role: "assistant",
        content: [
          { type: "text", text: "Let me look." },
          {
            type: "tool-call",
            toolCallId: "cut",
            toolName: "read_trip",
            input: {},
          },
        ],
      },
    },
    {
      kind: "model",
      seq: 2,
      attachments: null,
      message: { role: "user", content: "Try again." },
    },
  ]);

  expect(history).toEqual([
    {
      role: "assistant",
      content: [{ type: "text", text: "Let me look." }],
    },
    { role: "user", content: "Try again." },
  ]);
});
