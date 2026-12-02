import type { createSdkMcpServer } from "@anthropic-ai/claude-agent-sdk";
import type { ReportLanguage } from "#src/fund/journal/say-in.ts";
import type { SourceProvider } from "#src/research/types.ts";
import type { FolderSync } from "./kept-folders.ts";
import type { OperationsLog } from "./operations-log.ts";
import type { PlatformClient } from "./platform-client.ts";
import type { Records } from "./records.ts";
import type { Roster, TeamSeat } from "./roster.ts";
import type { TeamFolders } from "./team-folders.ts";
import type { RecordLine } from "./unheard.ts";

export type SeatTool = NonNullable<
  Parameters<typeof createSdkMcpServer>[0]["tools"]
>[number];

/** One turn of a seat, as the session that runs it gets it. */
export interface SessionCall {
  seat: TeamSeat;
  /** The message: the seat's note, what it was not shown yet, then the lines of the program. */
  prompt: string;
  systemPrompt: string;
  tools: SeatTool[];
  /** The tools of the agent process itself that the session shows. */
  builtInTools: readonly string[];
  /** The tool names the session may call. */
  allowedTools: readonly string[];
  /** The session calls this when the seat calls one of the agent process's own tools. */
  onBuiltInTool: (name: string) => void;
  /** True while the turn has only heard speech and called nothing but the hand tools. */
  hearing: () => boolean;
  /**
   * The session calls this after an attempt of the turn failed and before
   * it tries again: it resolves when no tool call of that attempt still
   * runs, and what such a call still gives counts as shown to no one.
   */
  afterFailedAttempt: () => Promise<void>;
}

/** What runs the seats' turns: agent sessions, or canned seats with no model. */
export interface SeatSessions {
  /**
   * Runs one turn and gives what the seat writes at its end. Throws
   * `SeatDownError` when every attempt of the turn failed in the model
   * session; any other throw is a failure of the program.
   */
  run: (call: SessionCall) => Promise<string>;
  /** Stops every running session after a failure of the program. */
  stop: (error: Error) => void;
}

export interface TeamOptions {
  folders: TeamFolders;
  /** The team, which a hire or a dismissal changes during the day. */
  roster: Roster;
  platform: PlatformClient;
  research: SourceProvider;
  sessions: SeatSessions;
  /** Writes the platform's versions of the files that the seats change. */
  files: FolderSync;
  /** Writes the `records/` folder again when the record or the orders change. */
  records: Records;
  language: ReportLanguage;
  /** What this run did, for `records/operations/<date>.json`. */
  operations: OperationsLog;
  log: (line: string) => void;
  /**
   * Tools that every seat gets in place of the agent process's own web
   * tools (`BUILT_IN_TOOLS`), such as a scenario's stand-ins.
   */
  web?: readonly SeatTool[];
}

/**
 * What the program has for a seat besides the record: the start of the
 * day, the floor, the sign-off request (risk), its result (chair), and the
 * end of a meeting, which alone starts no turn.
 */
export type Due =
  "start" | "floor" | "signOff" | "signOffResult" | "meetingEnded";

/**
 * What a seat was shown: entries of the record by position, the orders it
 * was asked to sign off, and the orders whose decision it was shown.
 */
export interface Seen {
  positions: Set<number>;
  orders: Set<string>;
  decisions: Set<string>;
}

/** One turn of a seat, from the moment the program decides on it. */
export interface Turn {
  id: number;
  seat: TeamSeat;
  started: number;
  /** What this turn was shown, which a failure takes back. */
  seen: Seen;
  /** What the program had for the seat and gave it in this turn, which a failure gives back. */
  taken: { dues: Due[]; lines: string[]; news: string[] };
  /** Its message is composed. */
  collected: boolean;
  /** What its first turn of the run carries before what it is shown. */
  note: string | undefined;
  /** It started with the start of the day. */
  start: boolean;
  /** It started with nothing but meeting speech. */
  speechOnly: boolean;
  /** It started with nothing but the meeting: speech, the floor, or both. */
  byMeeting: boolean;
  /** It was shown a message or a report to its seat, at its start or under `Meanwhile:`. */
  addressed: boolean;
  /** It called a tool other than the hand tools. */
  calledWork: boolean;
  /** It called a tool other than the meeting's (`speak` and the hand tools). */
  worked: boolean;
  /** The session has returned or failed. */
  sessionDone: boolean;
  /** Time spent inside the chair's `speak` waiting for others. */
  blockedMs: number;
  /** The attempts of its session that failed and were tried again. */
  failedAttempts: number;
}

/** An entry just added to the record. */
export interface Said {
  line: RecordLine;
}
