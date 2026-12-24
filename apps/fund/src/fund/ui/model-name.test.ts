import { expect, it } from "vitest";
import { modelName } from "./model-name.ts";

it("writes a Claude model id as its family and version, and leaves any other id as it is", () => {
  expect(modelName("claude-opus-5-6")).toBe("Opus 5.6");
  expect(modelName("claude-sonnet-5")).toBe("Sonnet 5");
  expect(modelName("claude-haiku-4-5-20251001")).toBe("Haiku 4.5");
  expect(modelName("claude-opus-4-20250514")).toBe("Opus 4");
  expect(modelName("some-other-model")).toBe("some-other-model");
});
