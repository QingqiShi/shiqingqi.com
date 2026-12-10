import { cpSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PLUGIN = "fund";
const SOURCE = fileURLToPath(new URL("./skills", import.meta.url));

/** The skills every agent can load, under the names that the Claude Agent SDK gives them. */
export const TEAM_SKILLS: readonly string[] = readdirSync(SOURCE).map(
  (name) => `${PLUGIN}:${name}`,
);

/** The folder of the plugin that holds the team's skills, in the agent sessions' home folder. */
export function skillPluginDir(agentHome: string): string {
  return path.join(agentHome, "skill-plugin");
}

/**
 * Writes the team's skills as a plugin into the agent sessions' home folder
 * before a runner process starts. The SDK gives the model the path of a
 * skill's folder, so the copy puts that path under the team root and keeps
 * it out of the repository.
 */
export function writeSkillPlugin(agentHome: string): void {
  const dir = skillPluginDir(agentHome);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(path.join(dir, ".claude-plugin"), { recursive: true });
  writeFileSync(
    path.join(dir, ".claude-plugin", "plugin.json"),
    `${JSON.stringify({ name: PLUGIN, version: "0.0.0" })}\n`,
  );
  cpSync(SOURCE, path.join(dir, "skills"), { recursive: true });
}
