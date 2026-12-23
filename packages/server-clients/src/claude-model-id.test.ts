import { afterEach, expect, it, vi } from "vitest";
import { claudeModelId } from "./claude-model-id.ts";

afterEach(() => {
  vi.unstubAllEnvs();
});

it.each([
  ["production", "claude-sonnet-5-6"],
  ["preview", "claude-sonnet-5-6"],
  ["development", "claude-haiku-5-5"],
  [undefined, "claude-haiku-5-5"],
])("with VERCEL_ENV %s, calls %s", (environment, expected) => {
  vi.stubEnv("VERCEL_ENV", environment);
  vi.stubEnv("USE_DEPLOYED_MODELS", undefined);
  expect(claudeModelId("claude-sonnet-5-6")).toBe(expected);
});
