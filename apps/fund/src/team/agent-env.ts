import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import type { SeatModel } from "./model-plans.ts";

/** The long-lived subscription token of `claude setup-token`, which the seats sign in with. */
export const CLAUDE_TOKEN_FILE = path.join(
  homedir(),
  ".config/paper-fund/claude-oauth-token",
);

/** No subscription token is saved, and the seats sign in with nothing else. */
export class ClaudeTokenMissing extends Error {
  constructor() {
    super(
      "The team signs in only with a subscription token, and none is saved. Run `claude setup-token` and save the token it prints in ~/.config/paper-fund/claude-oauth-token, then rerun.",
    );
  }
}

export function readClaudeToken(file: string = CLAUDE_TOKEN_FILE): string {
  const token = existsSync(file) ? readFileSync(file, "utf8").trim() : "";
  if (token === "") throw new ClaudeTokenMissing();
  return token;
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
 * The environment of a seat's agent process. Only the variables it needs
 * to find the subscription login, plus the settings that hold it to
 * `model`, keep the account's connectors out, and bound what a long session
 * costs. No API key, no other `CLAUDE_*` or `ANTHROPIC_*` setting and
 * nothing from the app's env files reaches it, because an API key would
 * outrank the subscription. Its home folder is `home`, not the user's, so
 * that it reads no account settings. It signs in with `claudeToken`, never
 * with the keychain's login: under that login the agent process gives the
 * model the account's email address, and the login reaches a time limit
 * that no unattended run can renew.
 */
export function agentEnv(
  hostEnv: Partial<Record<string, string>>,
  home: string,
  model: SeatModel,
  claudeToken: string,
): Record<string, string> {
  const env: Record<string, string> = {};
  for (const name of PASSED_ON) {
    const value = hostEnv[name];
    if (value !== undefined && value !== "") env[name] = value;
  }
  env.HOME = home;
  env.CLAUDE_CODE_OAUTH_TOKEN = claudeToken;
  env.CLAUDE_CODE_SUBAGENT_MODEL = model;
  env.CLAUDE_CODE_SUBAGENT_MODEL_FORCE = "1";
  env.ENABLE_CLAUDEAI_MCP_SERVERS = "false";
  env.CLAUDE_CODE_AUTO_COMPACT_WINDOW = "400000";
  env.CLAUDE_CODE_PROMPT_CACHE_TTL = "5m";
  return env;
}
