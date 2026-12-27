import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { HarnessValues } from "@tuja/agent-harness/types";
import { enabledSkills } from "@tuja/agent-harness/value-of";

const PLUGIN = "fund";

/** The team's skills. */
export const TEAM_SKILLS = [
  "economic-data",
  "market-news",
  "yfinance",
] as const;

/** The skills that an agent can load, under the names that the Claude Agent SDK gives them. */
export function skillNames(values: HarnessValues): string[] {
  return enabledSkills(TEAM_SKILLS, values).map(
    ({ name }) => `${PLUGIN}:${name}`,
  );
}

/** The folder of the plugin that holds the team's skills, in the agent sessions' home folder. */
export function skillPluginDir(agentHome: string): string {
  return path.join(agentHome, "skill-plugin");
}

/**
 * Writes the team's skills as a plugin into the agent sessions' home folder
 * before a runner process starts, because the Agent SDK reads a skill from a
 * file.
 */
export function writeSkillPlugin(
  agentHome: string,
  values: HarnessValues,
): void {
  const dir = skillPluginDir(agentHome);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(path.join(dir, ".claude-plugin"), { recursive: true });
  writeFileSync(
    path.join(dir, ".claude-plugin", "plugin.json"),
    `${JSON.stringify({ name: PLUGIN, version: "0.0.0" })}\n`,
  );
  for (const { name, description, text } of enabledSkills(
    TEAM_SKILLS,
    values,
  )) {
    const folder = path.join(dir, "skills", name);
    mkdirSync(folder, { recursive: true });
    // The description is one line of the file's front matter.
    const line = description.replace(/\s+/g, " ").trim();
    writeFileSync(
      path.join(folder, "SKILL.md"),
      `---\nname: ${name}\ndescription: ${line}\n---\n\n${text}`,
    );
  }
}
