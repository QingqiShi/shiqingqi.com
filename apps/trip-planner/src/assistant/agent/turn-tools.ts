import { harnessKeys } from "@tuja/agent-harness/harness-keys";
import {
  enabledSkills,
  enabledTools,
  isEnabled,
} from "@tuja/agent-harness/value-of";
import { tool, type ToolSet } from "ai";
import "server-only";
import { asViewer } from "#src/trips/as-viewer.ts";
import { callAgentTool, ToolDenied, type AgentTool } from "./agent-tool.ts";
import { fileTools } from "./files/file-tools.ts";
import { LOAD_SKILL, loadSkill, TRIP_SKILLS } from "./load-skill.ts";
import { memoryTool } from "./memory-tool.ts";
import { researchTools } from "./research/research-tools.ts";
import { tripTools } from "./trip-tools.ts";
import type { TurnContext } from "./turn-context.ts";
import { hasStopped, TURN_STOPPED } from "./turn-stop.ts";

export const MEMORY = "memory";

/** The assistant's tools that this app defines, also those that the user turned off. */
export function ownTools(
  context: TurnContext,
): ({ name: string } & AgentTool)[] {
  const skills = enabledSkills(TRIP_SKILLS, context.values);
  return Object.entries({
    ...tripTools(context),
    ...researchTools(context),
    ...fileTools(context),
    ...(skills.length > 0 && { [LOAD_SKILL]: loadSkill(context, skills) }),
  }).map(([name, each]) => ({ name, ...each }));
}

/** The same tools in the same order for every turn, so that the cached prefix stays the same. */
export function turnTools(context: TurnContext): ToolSet {
  const unlessStopped = (agentTool: AgentTool): AgentTool => ({
    ...agentTool,
    execute: async (input, call) => {
      const stopped = await asViewer(context.db, context.userId, (tx) =>
        hasStopped(tx, context),
      );
      if (stopped) throw new ToolDenied(TURN_STOPPED);
      return agentTool.execute(input, call);
    },
  });
  const wrap = (name: string, agentTool: AgentTool) => {
    const { toModelOutput } = agentTool;
    return tool({
      description: agentTool.description,
      inputSchema: agentTool.inputSchema,
      execute: async (input: unknown, { toolCallId }) => {
        context.emit({ type: "tool", toolCallId, tool: name, state: "start" });
        try {
          return await callAgentTool(unlessStopped(agentTool), input, {
            toolCallId,
          });
        } finally {
          context.emit({ type: "tool", toolCallId, tool: name, state: "end" });
        }
      },
      ...(toModelOutput && {
        toModelOutput: ({ output }: { output: unknown }) =>
          toModelOutput(output),
      }),
    });
  };
  const { values } = context;
  return {
    ...Object.fromEntries(
      enabledTools(ownTools(context), values).map(({ name, ...each }) => [
        name,
        wrap(name, each),
      ]),
    ),
    ...(isEnabled(values, harnessKeys.toolEnabled(MEMORY)) && {
      [MEMORY]: memoryTool(context),
    }),
  };
}
