import "server-only";
import { z } from "zod";
import type { TripSkill } from "#src/assistant/skills/get-trip-skills.ts";
import { agentTool, ToolRefusal, type AgentTool } from "./agent-tool.ts";
import type { TurnContext } from "./turn-trust.ts";

export const LOAD_SKILL = "load_skill";

/** The tool that gives the model the app's own guides, one at a time, when it needs them. */
export function loadSkill(
  context: TurnContext,
  skills: readonly TripSkill[],
): AgentTool {
  const names = skills.map((skill) => skill.name).join(", ");
  return agentTool({
    description: `Gives one of the app's guides on how to plan trips. A guide holds what to ask, what to check and where each thing goes in the trip. Load the guide that fits before you act, and again only when its text is no longer in the conversation, such as after a summary; when two fit, such as the kind of trip and the planning of its days, load both. The guides, and when to use each:\n${skills
      .map(({ name, description }) => `- ${name}: ${description}`)
      .join("\n")}`,
    inputSchema: z.strictObject({
      name: z.string().describe("The name of one guide in the list."),
    }),
    execute: ({ name }) => {
      const skill = skills.find((each) => each.name === name);
      if (!skill) {
        throw new ToolRefusal(
          `No guide named "${name}". Use one of: ${names}.`,
        );
      }
      context.emit({ type: "worked", work: "skill" });
      return Promise.resolve({
        guide: skill.text,
        language:
          "The guide is in Chinese for every person. Answer in the language of the person's message, and write the trip's text in the trip's language.",
      });
    },
  });
}
