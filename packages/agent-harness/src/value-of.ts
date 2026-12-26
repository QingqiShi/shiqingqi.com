import { harnessKeys, OFF } from "./harness-keys.ts";
import type { HarnessValues, PromptSection } from "./types.ts";

/** The value under `key`. It throws when there is none, because an agent must never run without a part of its instructions. */
export function valueOf(values: HarnessValues, key: string): string {
  if (!Object.hasOwn(values, key)) {
    throw new Error(`The agent has no value for ${key}.`);
  }
  return values[key];
}

/** The user's choice for `key`. It throws when the code does not offer the choice. */
export function choiceOf<T extends string>(
  values: HarnessValues,
  key: string,
  options: readonly T[],
): T {
  const value = valueOf(values, key);
  const choice = options.find((option) => option === value);
  if (choice === undefined) {
    throw new Error(`${value} is not an option for ${key}.`);
  }
  return choice;
}

export function isEnabled(values: HarnessValues, key: string): boolean {
  return values[key] !== OFF;
}

/** Puts what only the code knows, such as a limit or a path, in the place of each `{{name}}` in a text. */
export function fillIn(
  text: string,
  variables: Readonly<Record<string, string | number>>,
): string {
  return text.replace(/\{\{(\w+)\}\}/g, (whole, name: string) =>
    Object.hasOwn(variables, name) ? String(variables[name]) : whole,
  );
}

export function toolDescription(
  values: HarnessValues,
  name: string,
  variables: Readonly<Record<string, string | number>> = {},
): string {
  return fillIn(valueOf(values, harnessKeys.toolDescription(name)), variables);
}

/** The tools that the user left on. */
export function enabledTools<T extends { name: string }>(
  tools: readonly T[],
  values: HarnessValues,
): T[] {
  return tools.filter(({ name }) =>
    isEnabled(values, harnessKeys.toolEnabled(name)),
  );
}

export interface SkillText {
  name: string;
  /** What the agent reads to decide whether it needs the skill. */
  description: string;
  text: string;
}

/** The skills that the user left on, with their words. */
export function enabledSkills(
  names: readonly string[],
  values: HarnessValues,
): SkillText[] {
  return names
    .filter((name) => isEnabled(values, harnessKeys.skillEnabled(name)))
    .map((name) => ({
      name,
      description: valueOf(values, harnessKeys.skillDescription(name)),
      text: valueOf(values, harnessKeys.skillBody(name)),
    }));
}

/** The variables for `promptOf` that put the sections with `insertedAs` in their places. */
export function insertedSections(
  sections: readonly PromptSection[],
  values: HarnessValues,
): Record<string, string> {
  return Object.fromEntries(
    sections.flatMap(({ key, insertedAs }) => {
      if (!insertedAs) return [];
      const text = valueOf(values, key);
      return [
        [insertedAs.name, text.trim() === "" ? "" : insertedAs.before + text],
      ];
    }),
  );
}

/** The sections as one prompt. A section that the user emptied is left out, and so is one that stands inside another. */
export function promptOf(
  sections: readonly Pick<PromptSection, "key" | "insertedAs">[],
  values: HarnessValues,
  variables: Readonly<Record<string, string | number>> = {},
): string {
  const prompt = sections
    .filter(({ insertedAs }) => insertedAs === undefined)
    .map(({ key }) => fillIn(valueOf(values, key), variables))
    .filter((text) => text.trim() !== "")
    .join("\n\n");
  if (prompt === "") throw new Error("The prompt of the agent is empty.");
  return prompt;
}
