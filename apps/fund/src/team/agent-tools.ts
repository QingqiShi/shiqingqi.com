import { z } from "zod";
import { BROWSER_SERVERS, browserTools } from "./browser-server.ts";
import type { TeamAgent } from "./roster.ts";
import type { AgentTool, TeamOptions } from "./types.ts";
import { workTools, type AfterCall } from "./work-tools.ts";

export const SERVER = "fund";

export const BUILT_IN_TOOLS: readonly string[] = [
  "WebSearch",
  "WebFetch",
  "Skill",
  "Agent",
];

/** Whether an agent session with these built-in tools gets a browser. It comes with the real web search, so a scenario with stand-ins has none. */
export function hasBrowser(builtInTools: readonly string[]): boolean {
  return builtInTools.includes("WebSearch");
}

/** The tool names an agent session may call: the runner's tools, the built-in tools of the Claude Agent SDK, and the browsers'. The sub-agents' browsers are here too, because a sub-agent may call only what its agent session may. */
export function allowedNames(
  tools: readonly AgentTool[],
  builtInTools: readonly string[],
): string[] {
  return [
    ...tools.map((given) => `mcp__${SERVER}__${given.name}`),
    ...builtInTools,
    ...(hasBrowser(builtInTools)
      ? Object.values(BROWSER_SERVERS).flatMap(browserTools)
      : []),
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
    ...workTools(agent, { ...options, afterCall }),
    ...(options.web ?? []),
  ];
}
