import { cpSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PLUGIN = "fund";
const SOURCE = fileURLToPath(new URL("./skills", import.meta.url));

/** The skills every agent can load, by the name the agent process gives them. */
export const TEAM_SKILLS: readonly string[] = readdirSync(SOURCE).map(
  (name) => `${PLUGIN}:${name}`,
);

/** The folder of the plugin that carries the team's skills, in the agent processes' home folder. */
export function skillPluginDir(agentHome: string): string {
  return path.join(agentHome, "skill-plugin");
}

/**
 * Writes the team's skills as a plugin into the agent processes' home folder
 * before a runner process starts, so that a skill's folder, which the agent process gives the
 * model, is under the team root and not in the repository.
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
