import { tool } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import { RUNNER_TOOL_INPUTS } from "#src/fund/runner/runner-tool-inputs.ts";
import { addressProblem } from "./address-problem.ts";
import { answer, type ToolAnswer } from "./answer.ts";
import type { MeetingState } from "./meeting-state.ts";
import { colleagueLine, type TeamAgent } from "./roster.ts";
import { ANALYST_STANDARDS } from "./system-prompt.ts";
import type { AgentTool, TeamOptions } from "./types.ts";
import { workTools, type AfterCall } from "./work-tools.ts";

export const SERVER = "fund";

export const BUILT_IN_TOOLS: readonly string[] = [
  "WebSearch",
  "WebFetch",
  "Skill",
  "Agent",
];

/** The tool names an agent session may call: the runner's tools and the built-in tools of the Claude Agent SDK. */
export function allowedNames(
  tools: readonly AgentTool[],
  builtInTools: readonly string[],
): string[] {
  return [
    ...tools.map((given) => `mcp__${SERVER}__${given.name}`),
    ...builtInTools,
  ];
}

const orderIdSchema = z.object({ id: z.string() });
const signOffSchema = z.object({ orderId: z.string(), verdict: z.string() });
const cancelSchema = z.object({ orderId: z.string() });

/** Which order a tool call acted on and how (proposed, approved, vetoed or cancelled), for the runner events. Undefined for any other tool. */
export function orderAction(
  name: string,
  input: unknown,
  body: unknown,
): { action: string; order: string } | undefined {
  if (name === "propose_order") {
    return {
      action: "proposed",
      order: orderIdSchema.safeParse(body).data?.id ?? "",
    };
  }
  if (name === "sign_off") {
    const given = signOffSchema.safeParse(input).data;
    return {
      action: given?.verdict === "veto" ? "vetoed" : "approved",
      order: given?.orderId ?? "",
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

function sendPrivateMessage(
  agent: TeamAgent,
  others: readonly TeamAgent[],
  { options, meetingState, send }: AgentToolsDeps,
): AgentTool {
  // An agent other than the PM ends a turn with a report, as its system prompt says, so only the PM needs this warning.
  const only =
    agent.role === "pm"
      ? " Outside a meeting, this is the only way to reach a colleague. Nothing else you write is shown to anyone."
      : "";
  return tool(
    "send_private_message",
    `Sends a private message to one or more colleagues. A colleague who is idle gets it at once and starts a turn. A colleague who is in a turn gets it when one of their tool calls ends, or else when that turn ends. This tool is denied while a meeting is on.${only} Your colleagues: ${others.map(colleagueLine).join("; ")}.`,
    {
      to: z.array(z.string().min(1)).min(1),
      message: z.string().min(1),
    },
    async ({ to, message }) => {
      const toAgents = [...new Set(to)];
      const problem =
        meetingState.privateMessageProblem(agent) ??
        addressProblem(options.roster, agent.id, toAgents);
      if (problem !== undefined) return answer(problem, true);
      options.log(
        `   ${agent.id} sends a private message to ${toAgents.join(", ")}`,
      );
      await send(agent.id, message, toAgents);
      options.metrics.privateMessageSent(agent.id);
      return answer("Sent.");
    },
  );
}

interface AgentToolsDeps {
  options: TeamOptions;
  meetingState: MeetingState;
  /** The key that names this team session in the team folder (`sessionKeys`). */
  sessionKey: string;
  /** Adds a private message to the message log and delivers it. */
  send: (agentId: string, message: string, toAgents: string[]) => Promise<void>;
  afterCall: AfterCall;
  /** The PM hires an analyst, who starts work when the PM sends it work. */
  hire: (input: unknown) => Promise<ToolAnswer>;
  /** The PM dismisses an analyst, at once. */
  dismiss: (input: unknown) => Promise<ToolAnswer>;
}

/** The PM's tools that change the team. Each takes the inputs of its server route, and the runner adds its own part of a hire or a dismissal. */
function teamTools({ hire, dismiss }: AgentToolsDeps): AgentTool[] {
  const hiring = RUNNER_TOOL_INPUTS.hire_analyst;
  const dismissing = RUNNER_TOOL_INPUTS.dismiss_analyst;
  return [
    tool(
      "hire_analyst",
      `${hiring.description} Each analyst is given these standards:\n${ANALYST_STANDARDS.map((line) => `- ${line}`).join("\n")}`,
      hiring.input.shape,
      hire,
    ),
    tool(
      "dismiss_analyst",
      dismissing.description,
      dismissing.input.shape,
      dismiss,
    ),
  ];
}

/**
 * Every agent gets its work tools, `send_private_message` and `speak`. Every
 * agent except the PM also gets tools to raise and lower a hand. The PM's
 * `speak` calls on a colleague, and the PM can also hire and dismiss
 * analysts. Whether `speak` and the hand tools work depends on the meeting:
 * they are denied when the meeting's rules forbid them.
 */
export function agentTools(
  agent: TeamAgent,
  deps: AgentToolsDeps,
): AgentTool[] {
  const { options, meetingState } = deps;
  const others = options.roster.agents.filter((other) => other.id !== agent.id);
  const tools: AgentTool[] = [
    ...workTools(agent, {
      ...options,
      sessionKey: deps.sessionKey,
      afterCall: deps.afterCall,
    }),
    ...(options.web ?? []),
  ];
  if (others.length > 0) tools.push(sendPrivateMessage(agent, others, deps));
  if (agent.role === "pm") {
    if (others.length > 0) tools.push(meetingState.pmSpeak(agent, others));
    tools.push(...teamTools(deps));
  } else {
    tools.push(
      meetingState.speak(agent),
      meetingState.raiseHand(agent),
      meetingState.lowerHand(agent),
    );
  }
  return tools;
}
