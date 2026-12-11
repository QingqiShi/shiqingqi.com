import type { createSdkMcpServer } from "@anthropic-ai/claude-agent-sdk";
import type { PromptPart } from "#src/fund/runner/transcript-entry.ts";
import type { ReportLanguage } from "#src/fund/trade-log/say-in.ts";
import type { SourceProvider } from "#src/research/types.ts";
import type { LogsFolder } from "./logs-folder.ts";
import type { ProcessMetricsLog } from "./process-metrics-log.ts";
import type { Roster, TeamAgent } from "./roster.ts";
import type { RunnerEvents } from "./runner-events.ts";
import type { ServerClient } from "./server-client.ts";
import type { FolderSync } from "./synced-folders.ts";
import type { TeamFolders } from "./team-folders.ts";
import type { MessageLogLine, SpokenKind } from "./undelivered.ts";

export type AgentTool = NonNullable<
  Parameters<typeof createSdkMcpServer>[0]["tools"]
>[number];

/** How full an agent session's context window is after one of the agent's responses. The site reads it from a `context` runner event. */
export interface AgentContext {
  /** The tokens that the response read: the agent's whole context. */
  tokens: number;
  /** The window that the agent session measures its context against. */
  window: number;
  /** The tokens at which the agent session compacts its context. */
  compactAt: number;
  /** How many times the agent session compacted its context in this runner process. */
  compactions: number;
}

/** One turn of an agent, as passed to the agent session that runs it. */
export interface AgentSessionCall {
  agent: TeamAgent;
  /** The message: the agent's note, then what has not been delivered to the agent yet, then the runner's lines. */
  prompt: string;
  /** The parts that make up `prompt`, one paragraph each, for the transcript on the site. */
  parts?: readonly PromptPart[];
  systemPrompt: string;
  tools: AgentTool[];
  /** The built-in tools of the Claude Agent SDK that the agent session shows. */
  builtInTools: readonly string[];
  /** The tool names the agent session may call. */
  allowedTools: readonly string[];
  /** The agent session calls this when the agent calls one of the SDK's built-in tools. */
  onBuiltInTool: (name: string) => void;
  /** The agent session calls this after each of the agent's responses, with how full its context window is. */
  onContext: (context: AgentContext) => void;
  /** True while the turn has only heard speech and called nothing but the hand tools. */
  hearing: () => boolean;
  /**
   * The agent session calls this after an attempt of the turn fails and
   * before the next attempt. It resolves once no tool call of the failed
   * attempt is still running. Whatever such a call still gives counts as
   * delivered to no one.
   */
  afterFailedAttempt: () => Promise<void>;
  /** The messages that reach the agent while the turn runs. */
  midTurn: MidTurn;
}

/**
 * Messages to an agent that arrive while its turn runs. The agent session
 * delivers them to the agent when one of its tool calls ends. A message
 * that the session does not deliver waits for the agent's next turn.
 */
export interface MidTurn {
  /** Calls `listener` whenever a message may have arrived. Returns the function that stops it. */
  listen: (listener: () => void) => () => void;
  /** The messages that were not delivered to the agent and that no earlier `take` of the turn holds, as one message. Undefined when there are none. */
  take: () => MidTurnMessage | undefined;
}

/** Messages taken for an agent during its turn. Each ends with `delivered` or `returned`. */
export interface MidTurnMessage {
  text: string;
  /** The parts that make up `text`, for the transcript on the site. */
  parts: readonly PromptPart[];
  /** The agent got the messages: they count as delivered in its turn. */
  delivered: () => void;
  /** The agent did not get them: they wait for its next turn. */
  returned: () => void;
}

/** What runs the agents' turns: agent sessions, or scripted agents with no model. */
export interface AgentSessions {
  /**
   * Runs one turn and returns what the agent writes at its end. Throws
   * `AgentUnavailableError` when every attempt of the turn failed in the
   * agent session. Any other throw is a failure of the runner.
   */
  run: (call: AgentSessionCall) => Promise<string>;
  /** Stops every running agent session after a failure of the runner. */
  stop: (error: Error) => void;
}

export interface TeamOptions {
  folders: TeamFolders;
  /** The team, which a hire or a dismissal changes during the day. */
  roster: Roster;
  server: ServerClient;
  research: SourceProvider;
  sessions: AgentSessions;
  /** Writes the server's versions of the files that the agents change. */
  files: FolderSync;
  /** Writes the `logs/` folder again when the message log or the orders change. */
  logs: LogsFolder;
  language: ReportLanguage;
  /** What this runner process did, for `logs/metrics/<key>.json`. */
  metrics: ProcessMetricsLog;
  log: (line: string) => void;
  /**
   * Tools that every agent gets in place of the SDK's built-in web tools
   * (`BUILT_IN_TOOLS`), such as a scenario's stand-ins.
   */
  web?: readonly AgentTool[];
}

/**
 * A pending notice is something the runner holds for an agent, besides the
 * message log and a call from the PM. It is the start of the day, the
 * sign-off request (for the risk officer), its result (for the PM), or the
 * end of a meeting. The end of a meeting alone starts no turn.
 */
export type PendingNotice =
  "start" | "signOff" | "signOffResult" | "meetingEnded";

/**
 * What was delivered to an agent: entries of the message log by position,
 * the orders it was asked to sign off, and the orders whose decision was
 * delivered to it.
 */
export interface Delivered {
  positions: Set<number>;
  orders: Set<string>;
  decisions: Set<string>;
}

/** One turn of an agent, from the moment the runner decides to start it. */
export interface Turn {
  id: number;
  agent: TeamAgent;
  started: number;
  /** What this turn delivered. A failure takes it back. */
  delivered: Delivered;
  /** What the runner had for the agent and gave it in this turn. A failure gives it back. */
  taken: { pendingNotices: PendingNotice[]; lines: string[]; news: string[] };
  /** Its message is composed. */
  collected: boolean;
  /** The note that comes first in the agent's first turn in the runner process, before what is delivered to it. */
  note: string | undefined;
  /** It started with the start of the day. */
  start: boolean;
  /** It started with nothing but meeting speech. */
  speechOnly: boolean;
  /** It started with nothing but the meeting: speech, a call from the PM, or both. Never the PM's. */
  byMeeting: boolean;
  /** The PM's: it started because everyone at the meeting has heard everything (`Team.#everyoneHeard`). */
  everyoneHeard: boolean;
  /** The PM's: it spoke at a meeting. */
  spoke: boolean;
  /** It called a tool other than the hand tools. */
  calledWork: boolean;
  /** It called a tool other than the meeting's (`speak` and the hand tools). */
  worked: boolean;
  /** What it wrote at its end is in the message log, or it has nothing to record. */
  closed: boolean;
}

/** A call from the PM, from when the PM calls on an agent until that agent speaks or the turn to which the call was delivered ends. */
export interface CalledOn {
  agent: string;
  /** The turn to which `CALLED_ON_LINE` was delivered. */
  deliveredIn?: Turn;
}

/** A hand that is up. */
export interface Hand {
  agent: string;
  /** The turn of the PM that was told of it. */
  toldIn?: Turn;
}

/** A meeting, from its first speech. */
export interface Meeting {
  /** The hands up, in the order they went up. */
  hands: readonly Hand[];
  /** The message log position of its first speech, once that is in the message log. */
  from: number | undefined;
  /** The turn in which `MEETING_RULES` was delivered to each agent. */
  told: Map<string, Turn>;
}

/** What the meeting state needs from the team. */
export interface MeetingStateHost {
  roster: Roster;
  log: (line: string) => void;
  /** Adds an entry to the message log and delivers it; `onAdded` runs before it is delivered. */
  say: (
    agentId: string,
    kind: SpokenKind,
    body: string,
    to: { toAgents?: readonly string[]; toEveryone?: boolean },
    onAdded?: (line: MessageLogLine) => void,
  ) => Promise<void>;
  current: (agentId: string) => Turn | undefined;
  /** The PM's colleagues who are busy. */
  busy: () => string[];
  /** The colleagues with a report that was not delivered to the PM yet. */
  unreadReports: () => string[];
  /** The PM's colleagues who are in a turn or have something waiting that starts one. */
  unfinished: () => string[];
  /** True when something waits for the PM's next turn, other than the hands and everyone having heard. */
  pmWaits: () => boolean;
  /** True in a runner process for one agent, where no colleague can take a turn. */
  alone: () => boolean;
  /** True while the agent is unavailable: it takes no turn for speech or for a call from the PM. */
  unavailable: (agentId: string) => boolean;
  /** A line that starts the PM's next turn. */
  tellPm: (line: string) => void;
  addPendingNotice: (agentId: string, notice: PendingNotice) => void;
  event: RunnerEvents["event"];
}
