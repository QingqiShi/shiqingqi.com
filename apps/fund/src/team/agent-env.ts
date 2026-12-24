import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import type { ModelPreset } from "./model-presets.ts";

/** The file with the long-lived subscription token from `claude setup-token`, when the user has saved one. */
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

/** The host variables that the agent process gets. It gets no others. */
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
 * Builds the environment of the agent process that runs an agent. It passes
 * only the host variables that the process needs to find the subscription
 * login. It also sets variables that give each subagent the preset's model,
 * keep the account's connectors out, bound what a long agent session costs,
 * and fix the version of each model, so that the model behind the fund's
 * record never changes with an update of the Agent SDK: the first start of a
 * new release once ran `sonnet` on the version before. Unless the preset
 * forces its subagent model, the agent's call or the subagent's type can name
 * another one.
 *
 * The process gets no API key, no other `CLAUDE_*` or `ANTHROPIC_*` setting,
 * and nothing from the app's env files, because an API key would outrank the
 * subscription. Its home folder is `home`, not the user's.
 *
 * With `claudeToken`, the process signs in with that subscription token
 * instead of the keychain's login. The keychain login reaches a time limit,
 * and no unattended runner process can renew it.
 */
export function agentEnv(
  hostEnv: Partial<Record<string, string>>,
  home: string,
  preset: Pick<ModelPreset, "subagent" | "forceSubagent">,
  claudeToken?: string,
): Record<string, string> {
  const env: Record<string, string> = {};
  for (const name of PASSED_ON) {
    const value = hostEnv[name];
    if (value !== undefined && value !== "") env[name] = value;
  }
  env.HOME = home;
  if (claudeToken !== undefined) env.CLAUDE_CODE_OAUTH_TOKEN = claudeToken;
  env.CLAUDE_CODE_SUBAGENT_MODEL = preset.subagent;
  if (preset.forceSubagent) env.CLAUDE_CODE_SUBAGENT_MODEL_FORCE = "1";
  env.ANTHROPIC_DEFAULT_FABLE_MODEL = "claude-fable-5-2";
  env.ANTHROPIC_DEFAULT_SONNET_MODEL = "claude-sonnet-5-6";
  env.ANTHROPIC_DEFAULT_OPUS_MODEL = "claude-opus-5-6";
  env.ENABLE_CLAUDEAI_MCP_SERVERS = "false";
  env.CLAUDE_CODE_AUTO_COMPACT_WINDOW = "400000";
  env.CLAUDE_CODE_PROMPT_CACHE_TTL = "5m";
  return env;
}
