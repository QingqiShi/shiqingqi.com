import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import type { AgentModel } from "./model-presets.ts";

/** The long-lived subscription token of `claude setup-token`, when the user saved one. */
export const CLAUDE_TOKEN_FILE = path.join(
  homedir(),
  ".config/paper-fund/claude-oauth-token",
);

export function readClaudeToken(
  file: string = CLAUDE_TOKEN_FILE,
): string | undefined {
  if (!existsSync(file)) return undefined;
  const token = readFileSync(file, "utf8").trim();
  return token === "" ? undefined : token;
}

/** The host variables the agent process gets; every other one stays out. */
const PASSED_ON = [
  "PATH",
  "HOME",
  "USER",
  "LOGNAME",
  "SHELL",
  "TMPDIR",
  "LANG",
] as const;

/**
 * The environment of the agent process that runs an agent. Only the
 * variables it needs to find the subscription login, plus the settings that
 * give a subagent `subagentModel` unless the agent's call or the subagent's
 * type names another, keep the account's connectors out, and bound what a
 * long agent session costs. No API key, no other `CLAUDE_*` or
 * `ANTHROPIC_*` setting and nothing from the app's env files reaches it,
 * because an API key would outrank the subscription. Its home folder is
 * `home`, not the user's. With `claudeToken` it signs in with that
 * subscription token instead of the keychain's login, which reaches a time
 * limit that no unattended runner process can renew.
 */
export function agentEnv(
  hostEnv: Partial<Record<string, string>>,
  home: string,
  subagentModel: AgentModel,
  claudeToken?: string,
): Record<string, string> {
  const env: Record<string, string> = {};
  for (const name of PASSED_ON) {
    const value = hostEnv[name];
    if (value !== undefined && value !== "") env[name] = value;
  }
  env.HOME = home;
  if (claudeToken !== undefined) env.CLAUDE_CODE_OAUTH_TOKEN = claudeToken;
  env.CLAUDE_CODE_SUBAGENT_MODEL = subagentModel;
  env.ENABLE_CLAUDEAI_MCP_SERVERS = "false";
  env.CLAUDE_CODE_AUTO_COMPACT_WINDOW = "400000";
  env.CLAUDE_CODE_PROMPT_CACHE_TTL = "5m";
  return env;
}
