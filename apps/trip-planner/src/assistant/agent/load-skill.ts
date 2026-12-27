import { toolDescription, type SkillText } from "@tuja/agent-harness/value-of";
import "server-only";
import { z } from "zod";
import { agentTool, ToolDenied, type AgentTool } from "./agent-tool.ts";
import type { TurnContext } from "./turn-context.ts";

export const LOAD_SKILL = "load_skill";

/** The names of the app's guides, in the order in which the model reads them. */
export const TRIP_SKILLS = [
  "reading-bookings",
  "planning-itinerary",
  "pre-departure-check",
  "self-drive-trip",
  "one-base-trip",
  "study-visit-trip",
] as const;

/** The tool that gives the model the app's own guides, one at a time, when it needs them. */
export function loadSkill(
  context: TurnContext,
  skills: readonly SkillText[],
): AgentTool {
  const [first, ...rest] = skills.map((skill) => skill.name);
  return agentTool({
    description: toolDescription(context.values, LOAD_SKILL, {
      guides: skills
        .map(({ name, description }) => `- ${name}: ${description}`)
        .join("\n"),
    }),
    inputSchema: z.strictObject({
      name: z.enum([first, ...rest]).describe("The guide to load."),
    }),
    execute: ({ name }) => {
      const skill = skills.find((each) => each.name === name);
      if (!skill) {
        throw new ToolDenied(`No guide named "${name}".`);
      }
      context.emit({ type: "worked" });
      return Promise.resolve(
        `<skill_content name="${name}">\n${skill.text.trim()}\n</skill_content>`,
      );
    },
  });
}
