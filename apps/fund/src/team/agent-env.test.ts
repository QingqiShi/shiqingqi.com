import { describe, expect, it } from "vitest";
import { agentEnv } from "./agent-env.ts";

const HOST = {
  PATH: "/usr/bin:/bin",
  HOME: "/Users/owner",
  ANTHROPIC_API_KEY: "host-api-key",
  CLAUDE_CODE_OAUTH_TOKEN: "host-token",
  FUND_RUNNER_SECRET: "runner-secret",
};

describe("agentEnv", () => {
  it("gives the agent process no credential of the host", () => {
    const env = agentEnv(HOST, "/team/agent-home", "haiku");
    expect(env.ANTHROPIC_API_KEY).toBeUndefined();
    expect(env.CLAUDE_CODE_OAUTH_TOKEN).toBeUndefined();
    expect(env.FUND_RUNNER_SECRET).toBeUndefined();
    expect(env.HOME).toBe("/team/agent-home");
  });

  it("signs in with the saved token, not the host's", () => {
    const env = agentEnv(HOST, "/team/agent-home", "haiku", "saved-token");
    expect(env.CLAUDE_CODE_OAUTH_TOKEN).toBe("saved-token");
    expect(env.ANTHROPIC_API_KEY).toBeUndefined();
  });
});
