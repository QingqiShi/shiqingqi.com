import { tool } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import { RUNNER_TOOL_INPUTS } from "#src/fund/runner/runner-tool-inputs.ts";
import { addressProblem } from "./address-problem.ts";
import { answer, type ToolAnswer } from "./answer.ts";
import type { Room } from "./room.ts";
import { colleagueLine, type TeamSeat } from "./roster.ts";
import { ANALYST_STANDARDS } from "./system-prompt.ts";
import type { SeatTool, TeamOptions } from "./types.ts";
import { workTools, type AfterCall } from "./work-tools.ts";

export const SERVER = "fund";

export const BUILT_IN_TOOLS: readonly string[] = [
  "WebSearch",
  "WebFetch",
  "Skill",
];

/** The names a session may call: the program's tools and the agent process's own. */
export function allowedNames(
  tools: readonly SeatTool[],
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

/** What an order action of the program's tools did to which order, for the timeline. */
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

function sendMessage(
  seat: TeamSeat,
  others: readonly TeamSeat[],
  { options, room, send }: SeatToolsDeps,
): SeatTool {
  // The others' text at the end of a turn of work is their report, which their system prompt states.
  const only =
    seat.role === "pm"
      ? " Outside a meeting this is the only way to reach a colleague: nothing else you write is shown to anyone."
      : "";
  return tool(
    "send_message",
    `Sends a message to one or more colleagues; it reaches them at the start of their next turn: at once when they are idle, when their turn ends otherwise. It is refused while a meeting is on.${only} Your colleagues: ${others.map(colleagueLine).join("; ")}.`,
    {
      to: z.array(z.string().min(1)).min(1),
      message: z.string().min(1),
    },
    async ({ to, message }) => {
      const toSeats = [...new Set(to)];
      const problem =
        room.messageProblem(seat) ??
        addressProblem(options.roster, seat.id, toSeats);
      if (problem !== undefined) return answer(problem, true);
      options.log(`   ${seat.id} sends a message to ${toSeats.join(", ")}`);
      await send(seat.id, message, toSeats);
      options.operations.messageSent(seat.id);
      return answer("Sent.");
    },
  );
}

interface SeatToolsDeps {
  options: TeamOptions;
  room: Room;
  /** This session's name in the folders (`sessionKeys`). */
  sessionKey: string;
  /** Records a message and delivers it. */
  send: (seatId: string, message: string, toSeats: string[]) => Promise<void>;
  afterCall: AfterCall;
  /** The chair hires an analyst, who starts work when the chair sends it work. */
  hire: (input: unknown) => Promise<ToolAnswer>;
  /** The chair lets an analyst go, at once. */
  dismiss: (input: unknown) => Promise<ToolAnswer>;
}

/** The chair's tools that change the team: the route's own inputs, around the runner's part of a hire and a dismissal. */
function teamTools({ hire, dismiss }: SeatToolsDeps): SeatTool[] {
  const hiring = RUNNER_TOOL_INPUTS.hire_analyst;
  const dismissing = RUNNER_TOOL_INPUTS.dismiss_analyst;
  return [
    tool(
      "hire_analyst",
      `${hiring.description} Those standards, as each analyst is given them:\n${ANALYST_STANDARDS.map((line) => `- ${line}`).join("\n")}`,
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
 * Every seat has its working tools, messages and `speak`; every seat but
 * the chair also raises and lowers a hand. The chair's `speak` gives the
 * floor, and the chair also hires and lets go of analysts. What `speak` and the hands may do depends on the meeting, by
 * refusal.
 */
export function seatTools(seat: TeamSeat, deps: SeatToolsDeps): SeatTool[] {
  const { options, room } = deps;
  const others = options.roster.seats.filter((other) => other.id !== seat.id);
  const tools: SeatTool[] = [
    ...workTools(seat, {
      ...options,
      sessionKey: deps.sessionKey,
      afterCall: deps.afterCall,
    }),
    ...(options.web ?? []),
  ];
  if (others.length > 0) tools.push(sendMessage(seat, others, deps));
  if (seat.role === "pm") {
    if (others.length > 0) tools.push(room.chairSpeak(seat, others));
    tools.push(...teamTools(deps));
  } else {
    tools.push(room.speak(seat), room.raiseHand(seat), room.lowerHand(seat));
  }
  return tools;
}
