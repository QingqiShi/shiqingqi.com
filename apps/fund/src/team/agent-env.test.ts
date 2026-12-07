import { describe, expect, it } from "vitest";
import { agentEnv } from "./agent-env.ts";

describe("agentEnv", () => {
  it("gives the agent process no credential of the host", () => {
    const env = agentEnv(
      {
        PATH: "/usr/bin:/bin",
        HOME: "/Users/owner",
        ANTHROPIC_API_KEY: "host-api-key",
        CLAUDE_CODE_OAUTH_TOKEN: "host-token",
        FUND_RUNNER_SECRET: "runner-secret",
      },
      "/team/agent-home",
      "haiku",
    );
    expect(env.ANTHROPIC_API_KEY).toBeUndefined();
    expect(env.CLAUDE_CODE_OAUTH_TOKEN).toBeUndefined();
    expect(env.FUND_RUNNER_SECRET).toBeUndefined();
    expect(env.HOME).toBe("/team/agent-home");
  });
});
