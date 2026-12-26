import {
  cpSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { editedSkills, NO_EDITS } from "@tuja/agent-harness/edited-text";
import type { HarnessEdits } from "@tuja/agent-harness/types";

const PLUGIN = "fund";
const SOURCE = fileURLToPath(new URL("./skills", import.meta.url));

const SKILL_MD =
  /^---\nname: .+\ndescription: (?<description>.+)\n---\n+(?<text>[\s\S]+)$/;

export interface TeamSkill {
  name: string;
  description: string;
  text: string;
}

function skillFile(dir: string, name: string): string {
  return path.join(dir, name, "SKILL.md");
}

/** The skills in the code, before the user's edits. */
export const TEAM_SKILLS: readonly TeamSkill[] = readdirSync(SOURCE).map(
  (name) => {
    const parts = SKILL_MD.exec(
      readFileSync(skillFile(SOURCE, name), "utf8"),
    )?.groups;
    if (!parts) throw new Error(`${name}/SKILL.md has no description or text.`);
    return { name, description: parts.description, text: parts.text };
  },
);

/** The skills that an agent can load, under the names that the Claude Agent SDK gives them. */
export function skillNames(edits: HarnessEdits = NO_EDITS): string[] {
  return editedSkills(TEAM_SKILLS, edits).map(
    ({ name }) => `${PLUGIN}:${name}`,
  );
}

/** The folder of the plugin that holds the team's skills, in the agent sessions' home folder. */
export function skillPluginDir(agentHome: string): string {
  return path.join(agentHome, "skill-plugin");
}

/**
 * Writes the team's skills, with the user's edits, as a plugin into the agent sessions' home folder
 * before a runner process starts. The SDK gives the model the path of a
 * skill's folder, so the copy puts that path under the team root and keeps
 * it out of the repository.
 */
export function writeSkillPlugin(
  agentHome: string,
  edits: HarnessEdits = NO_EDITS,
): void {
  const dir = skillPluginDir(agentHome);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(path.join(dir, ".claude-plugin"), { recursive: true });
  writeFileSync(
    path.join(dir, ".claude-plugin", "plugin.json"),
    `${JSON.stringify({ name: PLUGIN, version: "0.0.0" })}\n`,
  );
  const target = path.join(dir, "skills");
  for (const skill of editedSkills(TEAM_SKILLS, edits)) {
    const { name } = skill;
    cpSync(path.join(SOURCE, name), path.join(target, name), {
      recursive: true,
    });
    const own = TEAM_SKILLS.find((each) => each.name === name);
    if (own?.description === skill.description && own.text === skill.text) {
      continue;
    }
    // The description is one line of the file's front matter.
    const description = skill.description.replace(/\s+/g, " ").trim();
    writeFileSync(
      skillFile(target, name),
      `---\nname: ${name}\ndescription: ${description}\n---\n\n${skill.text}`,
    );
  }
}
