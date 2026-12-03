import type { SeatModel } from "./model-plans.ts";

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
 * The environment of a seat's agent process. Only the variables it needs
 * to find the subscription login, plus the settings that hold it to
 * `model`, keep the account's connectors out, and bound what a long session
 * costs. No API key, no other `CLAUDE_*` or `ANTHROPIC_*` setting and
 * nothing from the app's env files reaches it, because an API key would
 * outrank the subscription. Its home folder is `home`, not the owner's, so
 * that it reads no account settings.
 */
export function agentEnv(
  hostEnv: Partial<Record<string, string>>,
  home: string,
  model: SeatModel,
): Record<string, string> {
  const env: Record<string, string> = {};
  for (const name of PASSED_ON) {
    const value = hostEnv[name];
    if (value !== undefined && value !== "") env[name] = value;
  }
  env.HOME = home;
  env.CLAUDE_CODE_SUBAGENT_MODEL = model;
  env.CLAUDE_CODE_SUBAGENT_MODEL_FORCE = "1";
  env.ENABLE_CLAUDEAI_MCP_SERVERS = "false";
  env.CLAUDE_CODE_AUTO_COMPACT_WINDOW = "400000";
  env.CLAUDE_CODE_PROMPT_CACHE_TTL = "5m";
  return env;
}
