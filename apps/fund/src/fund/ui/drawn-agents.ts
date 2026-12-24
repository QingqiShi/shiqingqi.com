import type { MeetingState } from "../message-log/meeting-state-of.ts";
import type { AgentContext } from "../runner-events/agent-context-of.ts";
import type { Subagent } from "../runner-events/step-subagents.ts";
import type { RoomAgent } from "../views/load-live-message-log.ts";
import type { MessageLogLine } from "../views/load-team-session.ts";
import { placeOf, subagentLook, type AgentLook } from "./agent-looks.ts";
import type { AgentPose } from "./agent-sprite.tsx";
import { isBrowserTool } from "./is-browser-tool.ts";
import type { BubbleKind } from "./room-bubble.tsx";

/** An agent in the room as the scenes draw it. */
export interface DrawnAgent {
  id: string;
  /** Whether it is a sub-agent, which never sits in a meeting. */
  subagent: boolean;
  look: AgentLook;
  label: string;
  /** What it does now, under its name, while it is in a turn. */
  doing: string | null;
  pose: AgentPose;
  bubble: BubbleKind | null;
  /** Lit while the agent is in a turn, closed when it is not, and open when the page does not know. */
  laptop: "lit" | "open" | "closed";
  hand: boolean;
  /** `now`: it jumps when it acts. `later`: it jumps a little later, when a message reaches it. */
  hop: "now" | "later" | null;
  /** Seconds into its loops. */
  phase: number;
  /** How full its context window is; null before its first response in this runner process. */
  context: AgentContext | null;
}

const TOOL_POSES: Partial<Record<string, BubbleKind>> = {
  bash: "code",
  get_data: "data",
  WebSearch: "search",
  WebFetch: "search",
  send_private_message: "msg",
  get_status: "book",
  speak: "speak",
};

/** Each agent breathes and blinks on its own clock. */
const PHASES = [0, 1.31, 0.57, 2.03, 0.88, 1.66, 0.29, 2.41];

const FALLBACK_LOOK: AgentLook = { tint: "rose", hat: "beret" };

/** Whether the entry is drawn as a letter from its sender to its addressees: a private message or a report. */
export function isLetter(
  entry: MessageLogLine | null,
): entry is MessageLogLine {
  return entry?.kind === "private_message" || entry?.kind === "report";
}

function busyBubble(tool: string | null): BubbleKind {
  if (tool === null) return "think";
  return TOOL_POSES[tool] ?? (isBrowserTool(tool) ? "search" : "other");
}

/** Each sub-agent at work, at a desk of its own, named by its task. */
export function drawnSubagents({
  subagents,
  subagentLabel,
  toolLabel,
}: {
  subagents: readonly Subagent[];
  subagentLabel: (subagent: Subagent) => string;
  toolLabel: (tool: string | null) => string;
}): DrawnAgent[] {
  return subagents.map((subagent) => {
    const bubble = busyBubble(subagent.tool);
    return {
      id: subagent.id,
      subagent: true,
      look: subagentLook(subagent),
      label: subagentLabel(subagent),
      doing: toolLabel(subagent.tool),
      pose: bubble,
      bubble,
      laptop: "lit",
      hand: false,
      hop: null,
      phase: PHASES[placeOf(subagent.id, PHASES.length)],
      context: null,
    };
  });
}

/** What each agent of the team shows at this moment. */
export function drawnAgents({
  team,
  looks,
  meetingState,
  now,
  working,
  contexts,
  agentLabel,
  toolLabel,
}: {
  team: readonly RoomAgent[];
  looks: ReadonlyMap<string, AgentLook>;
  meetingState: MeetingState;
  now: MessageLogLine | null;
  /** The agents in a turn, each with the tool it called last in that turn, or null before its first call. The whole map is null when it is not known who is in a turn. */
  working: ReadonlyMap<string, string | null> | null;
  contexts: Readonly<Partial<Record<string, AgentContext>>>;
  agentLabel: (agent: RoomAgent) => string;
  toolLabel: (tool: string | null) => string;
}): DrawnAgent[] {
  const hands = new Set(meetingState.hands);
  const addressees = new Set(isLetter(now) ? now.toAgents : []);
  const speaker = now?.kind === "said" ? now.agent : undefined;
  return team.map((agent, index) => {
    const tool = working?.get(agent.id);
    const inTurn = tool !== undefined;
    const busy: BubbleKind | null = inTurn ? busyBubble(tool) : null;
    const hand = hands.has(agent.id);
    const speaking = agent.id === speaker;
    const bubble = hand ? null : speaking ? "speak" : busy;
    const pose: AgentPose = hand
      ? "hand"
      : (bubble ?? (working === null ? "neutral" : "idle"));
    return {
      id: agent.id,
      subagent: false,
      look: looks.get(agent.id) ?? FALLBACK_LOOK,
      label: agentLabel(agent),
      doing: inTurn ? toolLabel(tool) : null,
      pose,
      bubble,
      laptop: inTurn ? "lit" : working === null ? "open" : "closed",
      hand,
      hop:
        now?.agent === agent.id
          ? "now"
          : addressees.has(agent.id)
            ? "later"
            : null,
      phase: PHASES[index % PHASES.length],
      context: contexts[agent.id] ?? null,
    };
  });
}
