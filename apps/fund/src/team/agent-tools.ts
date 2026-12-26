import { editedTools, NO_EDITS } from "@tuja/agent-harness/edited-text";
import { z } from "zod";
import { browserTools } from "./browser-server.ts";
import type { TeamAgent } from "./roster.ts";
import type { AgentTool, TeamOptions } from "./types.ts";
import { workTools, type AfterCall } from "./work-tools.ts";

export const SERVER = "fund";

export const BUILT_IN_TOOLS: readonly string[] = [
  "WebSearch",
  "WebFetch",
  "Skill",
  "Agent",
  "SendMessage",
];

/** Whether an agent session with these built-in tools gets a browser. It comes with the real web search, so a scenario with stand-ins has none. */
export function hasBrowser(builtInTools: readonly string[]): boolean {
  return builtInTools.includes("WebSearch");
}

/** The tool names an agent session may call: the runner's tools, the built-in tools of the Claude Agent SDK, and the browsers'. A sub-agent may call only what its agent session may. */
export function allowedNames(
  tools: readonly AgentTool[],
  builtInTools: readonly string[],
): string[] {
  return [
    ...tools.map((given) => `mcp__${SERVER}__${given.name}`),
    ...builtInTools,
    ...(hasBrowser(builtInTools) ? browserTools() : []),
  ];
}

const orderIdSchema = z.object({ id: z.string() });
const cancelSchema = z.object({ orderId: z.string() });

/** Which order a tool call acted on and how (placed or cancelled), for the runner events. Undefined for any other tool. */
export function orderAction(
  name: string,
  input: unknown,
  body: unknown,
): { action: string; order: string } | undefined {
  if (name === "place_order") {
    return {
      action: "placed",
      order: orderIdSchema.safeParse(body).data?.id ?? "",
    };
  }
  if (name === "cancel_order") {
    return {
      action: "cancelled",
      order: cancelSchema.safeParse(input).data?.orderId ?? "",
    };
  }
  return undefined;
}

interface AgentToolsDeps {
  options: TeamOptions;
  afterCall: AfterCall;
}

/** The agent's tools: its work tools, and the stand-in web tools when the options give them. */
export function agentTools(
  agent: TeamAgent,
  { options, afterCall }: AgentToolsDeps,
): AgentTool[] {
  return [
    ...editedTools(
      workTools(agent, { ...options, afterCall }),
      options.edits ?? NO_EDITS,
    ),
    ...(options.web ?? []),
  ];
}
