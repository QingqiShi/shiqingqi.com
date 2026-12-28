import type { Label, PromptSection } from "@tuja/agent-harness/types";
import { valueOf } from "@tuja/agent-harness/value-of";
import type { OpenedAgent } from "./open-agent.ts";

/** The names of the prompts of the agent and its sub-agents that have `{{name}}` in their text now. */
function promptsWith(
  name: string,
  { agent, values }: Pick<OpenedAgent, "agent" | "values">,
): Label[] {
  const has = (section: PromptSection) =>
    !section.fixed && valueOf(values, section.key).includes(`{{${name}}}`);
  return [
    ...agent.prompt.filter(has).map(({ title }) => title),
    ...agent.subagents
      .filter(({ prompt }) => prompt.some(has))
      .map(({ name: subagent }) => subagent),
  ];
}

/** When the agent reads a section and where the section stands, unless the agent always reads it in the order of the list. */
export function sectionNote(
  { condition, insertedAs }: PromptSection,
  opened: OpenedAgent,
): string | undefined {
  const { locale } = opened;
  const notes: Label[] = condition ? [condition] : [];
  if (insertedAs) {
    const slot = `{{${insertedAs.name}}}`;
    const places = promptsWith(insertedAs.name, opened);
    notes.push(
      places.length === 0
        ? {
            en: `No prompt has ${slot} now, so no agent reads this section.`,
            zh: `现在没有提示词写着 ${slot}，所以谁也读不到这一段。`,
          }
        : {
            en: `It goes in at ${slot} in: ${places.map(({ en }) => en).join(", ")}.`,
            zh: `它会填进这些提示词里 ${slot} 的位置：${places.map(({ zh }) => zh).join("、")}。`,
          },
    );
  }
  if (notes.length === 0) return undefined;
  return notes.map((note) => note[locale]).join(locale === "zh" ? "" : " ");
}
