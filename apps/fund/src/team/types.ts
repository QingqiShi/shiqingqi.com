import type { createSdkMcpServer } from "@anthropic-ai/claude-agent-sdk";
import type { PromptPart } from "#src/fund/runner/transcript-entry.ts";
import type { ReportLanguage } from "#src/fund/trade-log/say-in.ts";
import type { SourceProvider } from "#src/research/types.ts";
import type { FolderSync } from "./kept-folders.ts";
import type { OperationsLog } from "./operations-log.ts";
import type { PlatformClient } from "./platform-client.ts";
import type { Records } from "./records.ts";
import type { Roster, TeamSeat } from "./roster.ts";
import type { TeamFolders } from "./team-folders.ts";
import type { Timeline } from "./timeline.ts";
import type { RecordLine, SpokenKind } from "./unheard.ts";

export type SeatTool = NonNullable<
  Parameters<typeof createSdkMcpServer>[0]["tools"]
>[number];

/** One turn of a seat, as the session that runs it gets it. */
export interface SessionCall {
  seat: TeamSeat;
  /** The message: the seat's note, what it was not shown yet, then the lines of the program. */
  prompt: string;
  /** What `prompt` is made of, one paragraph each, for the transcript on the site. */
  parts?: readonly PromptPart[];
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
 * What the program has for a seat besides the record and the floor: the
 * start of the day, the sign-off request (risk), its result (chair), and the
 * end of a meeting, which alone starts no turn.
 */
export type Due = "start" | "signOff" | "signOffResult" | "meetingEnded";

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
  /** It started with nothing but the meeting: speech, the floor, or both. Never the chair's. */
  byMeeting: boolean;
  /** The chair's: it started because everyone at the meeting has heard everything (`Team.#lull`). */
  lull: boolean;
  /** The chair's: it spoke at a meeting. */
  spoke: boolean;
  /** It called a tool other than the hand tools. */
  calledWork: boolean;
  /** It called a tool other than the meeting's (`speak` and the hand tools). */
  worked: boolean;
  /** What it wrote at its end is on the record, or it has nothing to record. */
  closed: boolean;
}

/** The floor, from when the chair gives it until its holder speaks or the turn that was shown it ends. */
export interface Floor {
  seat: string;
  /** The turn that was shown `You have the floor.`. */
  shownIn?: Turn;
}

/** A hand that is up. */
export interface Hand {
  seat: string;
  /** The turn of the chair that was told of it. */
  toldIn?: Turn;
}

/** A meeting, from its first speech. */
export interface Meeting {
  /** The hands up, in the order they went up. */
  hands: readonly Hand[];
  /** The record position of its first speech, once that is on the record. */
  from: number | undefined;
  /** The turn in which each seat was shown `MEETING_RULES`. */
  told: Map<string, Turn>;
}

/** What the room uses of the team. */
export interface RoomHost {
  roster: Roster;
  log: (line: string) => void;
  /** Records an entry and delivers it; `onAdded` runs before it is delivered. */
  say: (
    seatId: string,
    kind: SpokenKind,
    body: string,
    to: { toSeats?: readonly string[]; toEveryone?: boolean },
    onAdded?: (line: RecordLine) => void,
  ) => Promise<void>;
  current: (seatId: string) => Turn | undefined;
  /** The chair's colleagues who are at work. */
  atWork: () => string[];
  /** The colleagues with a report that the chair was not shown yet. */
  unreadReports: () => string[];
  /** The chair's colleagues who are in a turn or have something waiting that starts one. */
  unfinished: () => string[];
  /** True when something waits for the chair's next turn, the hands and the lull aside. */
  chairWaits: () => boolean;
  /** True in a one-seat run, where no colleague can take a turn. */
  alone: () => boolean;
  /** True while the seat is down: it takes no turn for speech or the floor. */
  down: (seatId: string) => boolean;
  /** A line that starts the chair's next turn. */
  tellChair: (line: string) => void;
  addDue: (seatId: string, due: Due) => void;
  event: Timeline["event"];
}
