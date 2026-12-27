/** The values of a switch. A switch without a value is on. */
export const ON = "on";
export const OFF = "off";

/** The keys of the parts that every agent names in the same way. */
export const harnessKeys = {
  model: "model",
  effort: "effort",
  prompt: (section: string) => `prompt/${section}`,
  toolDescription: (tool: string) => `tool/${tool}/description`,
  toolEnabled: (tool: string) => `tool/${tool}/enabled`,
  skillDescription: (skill: string) => `skill/${skill}/description`,
  skillBody: (skill: string) => `skill/${skill}/body`,
  skillEnabled: (skill: string) => `skill/${skill}/enabled`,
  subagentModel: (id: string) => `subagent/${id}/model`,
  subagentEffort: (id: string) => `subagent/${id}/effort`,
  subagentDescription: (id: string) => `subagent/${id}/description`,
  subagentPrompt: (id: string, section: string) =>
    `subagent/${id}/prompt/${section}`,
} as const;
