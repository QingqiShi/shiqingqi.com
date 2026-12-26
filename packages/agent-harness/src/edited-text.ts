import { harnessKeys, OFF } from "./harness-keys.ts";
import type { HarnessEdits } from "./types.ts";

export const NO_EDITS: HarnessEdits = {};

export function editedText(
  edits: HarnessEdits,
  key: string,
  text: string,
): string {
  return Object.hasOwn(edits, key) ? edits[key] : text;
}

/** The user's choice for `key`, or `value` when there is none or when the code no longer offers it. */
export function editedChoice<T extends string>(
  edits: HarnessEdits,
  key: string,
  value: T,
  options: readonly T[],
): T {
  return options.find((option) => option === edits[key]) ?? value;
}

export function isEnabled(edits: HarnessEdits, key: string): boolean {
  return edits[key] !== OFF;
}

/** The tools that the user left on, each with the user's description. */
export function editedTools<
  T extends { name: string; description?: string | undefined },
>(tools: readonly T[], edits: HarnessEdits): T[] {
  return tools
    .filter(({ name }) => isEnabled(edits, harnessKeys.toolEnabled(name)))
    .map((tool) => {
      const key = harnessKeys.toolDescription(tool.name);
      return Object.hasOwn(edits, key)
        ? { ...tool, description: edits[key] }
        : tool;
    });
}

/** The skills that the user left on, each with the user's words. */
export function editedSkills<
  T extends { name: string; description: string; text: string },
>(skills: readonly T[], edits: HarnessEdits): T[] {
  return skills
    .filter(({ name }) => isEnabled(edits, harnessKeys.skillEnabled(name)))
    .map((skill) => ({
      ...skill,
      description: editedText(
        edits,
        harnessKeys.skillDescription(skill.name),
        skill.description,
      ),
      text: editedText(edits, harnessKeys.skillBody(skill.name), skill.text),
    }));
}

/** The prompt with the user's sections. A section that the user emptied is left out. */
export function editedPrompt(
  sections: readonly { key: string; text: string }[],
  edits: HarnessEdits,
): string {
  return sections
    .map(({ key, text }) => editedText(edits, key, text))
    .filter((text) => text.trim() !== "")
    .join("\n\n");
}
