import { WHOLE_PROMPT_ID } from "@tuja/agent-harness/agent-definition";
import type { AgentHarness, Label } from "@tuja/agent-harness/types";
import { partOfKey } from "./agent-path.ts";
import { PART_NAMES } from "./part-names.ts";

/** The page that shows the sections of a prompt as one text. */
export const WHOLE_PROMPT = {
  id: WHOLE_PROMPT_ID,
  title: { en: "Whole prompt", zh: "全文" },
} satisfies { id: string; title: Label };

/** The titles of the agent's pages, by their path under the agent. A tool and a skill are named by their segment. */
export function pageTitles({
  prompt,
  tools,
  subagents,
}: AgentHarness): Record<string, Label> {
  const deeper: [string, Label][] = [
    [`prompt/${WHOLE_PROMPT.id}`, WHOLE_PROMPT.title],
    ...prompt.map(({ key, title }): [string, Label] => [
      `prompt/${partOfKey(key)}`,
      title,
    ]),
    ...tools.map(({ id, name }): [string, Label] => [`tools/${id}`, name]),
    ...subagents.map(({ id, name }): [string, Label] => [
      `subagents/${id}`,
      name,
    ]),
  ];
  return { ...PART_NAMES, ...Object.fromEntries(deeper) };
}
