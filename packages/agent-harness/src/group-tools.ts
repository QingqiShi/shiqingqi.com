import type { HarnessTool, ToolGroup } from "./types.ts";

/** The group of the tools that no group names. */
export const OTHER_TOOLS = {
  id: "other",
  name: { en: "Other", zh: "其他" },
} satisfies Omit<ToolGroup, "tools">;

/** The tools in the groups that name them. A tool that no group names comes in a last group, so that a new tool always shows. */
export function groupTools(
  tools: readonly HarnessTool[],
  groups: readonly (Omit<ToolGroup, "tools"> & { tools: readonly string[] })[],
): ToolGroup[] {
  const named = new Set(groups.flatMap((group) => group.tools));
  return [
    ...groups.map((group) => ({
      ...group,
      tools: group.tools.flatMap(
        (name) => tools.find((tool) => tool.name === name) ?? [],
      ),
    })),
    { ...OTHER_TOOLS, tools: tools.filter((tool) => !named.has(tool.name)) },
  ].filter((group) => group.tools.length > 0);
}
