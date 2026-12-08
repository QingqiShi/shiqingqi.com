import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { agentEnv, ClaudeTokenMissing, readClaudeToken } from "./agent-env.ts";

const HOST = {
  PATH: "/usr/bin:/bin",
  HOME: "/Users/owner",
  ANTHROPIC_API_KEY: "host-api-key",
  CLAUDE_CODE_OAUTH_TOKEN: "host-token",
  FUND_RUNNER_SECRET: "runner-secret",
};

describe("agentEnv", () => {
  it("signs in with the saved token and gives the agent process no credential of the host", () => {
    const env = agentEnv(HOST, "/team/agent-home", "haiku", "saved-token");
    expect(env.CLAUDE_CODE_OAUTH_TOKEN).toBe("saved-token");
    expect(env.ANTHROPIC_API_KEY).toBeUndefined();
    expect(env.FUND_RUNNER_SECRET).toBeUndefined();
    expect(env.HOME).toBe("/team/agent-home");
  });
});

describe("readClaudeToken", () => {
  it("refuses to start the team without a saved token", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "fund-token-"));
    const blank = path.join(dir, "blank");
    writeFileSync(blank, "\n");
    expect(() => readClaudeToken(path.join(dir, "missing"))).toThrow(
      ClaudeTokenMissing,
    );
    expect(() => readClaudeToken(blank)).toThrow(ClaudeTokenMissing);
  });
});
