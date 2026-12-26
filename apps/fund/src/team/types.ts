import type { createSdkMcpServer } from "@anthropic-ai/claude-agent-sdk";
import type { HarnessValues } from "@tuja/agent-harness/types";
import type { PromptPart } from "#src/fund/runner/transcript-entry.ts";
import type { ReportLanguage } from "#src/fund/trade-log/say-in.ts";
import type { SourceProvider } from "#src/research/types.ts";
import type { LogsFolder } from "./logs-folder.ts";
import type { ProcessMetricsLog } from "./process-metrics-log.ts";
import type { Roster, TeamAgent } from "./roster.ts";
import type { ServerClient } from "./server-client.ts";
import type { FolderSync } from "./synced-folders.ts";
import type { TeamFolders } from "./team-folders.ts";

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

/** What a sub-agent did, by the id of the agent's call of the Agent tool that started it. */
export type SubagentEvent =
  | { kind: "start"; id: string; type: string; about: string }
  | { kind: "tool"; id: string; name: string }
  | { kind: "end"; id: string };

/** One turn of an agent, as passed to the agent session that runs it. */
export interface AgentSessionCall {
  agent: TeamAgent;
  /** The message: the agent's note, then the runner's lines. */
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
  /** The agent session calls this when a sub-agent that the agent started begins, calls a tool, or ends. */
  onSubagent: (event: SubagentEvent) => void;
  /**
   * The agent session calls this after an attempt of the turn fails and
   * before the next attempt. It resolves once no tool call of the failed
   * attempt is still running. Whatever such a call still gives counts as
   * delivered to no one.
   */
  afterFailedAttempt: () => Promise<void>;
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
  /** The team: the portfolio manager. */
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
  /** The portfolio manager's words and choices. They stay the same for the whole runner process, because a tool list that changes between turns misses the prompt cache. */
  values: HarnessValues;
}

/** One turn of an agent, from the moment the runner decides to start it. */
export interface Turn {
  id: number;
  agent: TeamAgent;
  started: number;
  /** What the runner had for the agent and gave it in this turn: the start of the team session, and its lines. A failure gives them back. */
  taken: { start: boolean; lines: string[] };
  /** The note that comes first in the agent's first turn in the runner process. */
  note: string | undefined;
  /** It started with the start of the team session. */
  start: boolean;
}
