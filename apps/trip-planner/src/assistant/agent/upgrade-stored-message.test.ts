import { expect, it } from "vitest";
import { upgradeStoredMessage } from "./upgrade-stored-message.ts";

it("reads a stored refused change as denied, and ask_person as ask_user", () => {
  expect(
    upgradeStoredMessage({ type: "change", decision: "refused", text: "x" }),
  ).toMatchObject({ decision: "denied" });
  expect(
    upgradeStoredMessage({
      role: "assistant",
      content: [{ type: "tool-call", toolName: "ask_person" }],
    }),
  ).toMatchObject({ content: [{ toolName: "ask_user" }] });
});
