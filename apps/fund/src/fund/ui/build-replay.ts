import {
  meetingStateOf,
  type MeetingState,
} from "../message-log/meeting-state-of.ts";
import type { AgentContext } from "../runner-events/agent-context-of.ts";
import type { ReplayEvent } from "../runner-events/load-replay-events.ts";
import {
  stepSubagents,
  type Subagents,
} from "../runner-events/step-subagents.ts";
import type { MessageLogLine } from "../views/load-team-session.ts";
import { chatItems, type ChatItem, type WorkItem } from "./work-items.ts";

type Working = ReadonlyMap<string, string | null>;
type Contexts = Readonly<Record<string, AgentContext>>;

/** An entry of the chat, with the time in the replay at which it plays. */
export type ReplayLine = ChatItem & {
  /** Milliseconds into the replay. */
  at: number;
  /** The meeting state after this entry. */
  meetingState: MeetingState;
};

/** A part of the session: a meeting, or the work between two of them. */
export interface ReplayChapter {
  meeting: boolean;
  /** The index of its first line, and the index after its last line. */
  from: number;
  to: number;
}

export interface Replay {
  lines: readonly ReplayLine[];
  chapters: readonly ReplayChapter[];
  /** Who is in a turn, the sub-agents at work, and how full each agent's context window is, sorted by time: each item holds from its `at` on. `working` is null from when it is not known. */
  activity: readonly {
    at: number;
    working: Working | null;
    subagents: Subagents;
    contexts: Contexts;
  }[];
  duration: number;
}

/** These entries end a runner process. Its start needs no entry, because a new runner process starts with no one in a turn. */
const PROCESS_ENDS = new Set(["interrupted", "closed"]);
const DWELL_MS: Partial<Record<string, number>> = {
  said: 3_500,
  private_message: 1_800,
  report: 2_200,
  hired: 1_800,
  dismissed: 1_800,
  hand: 1_000,
  note: 500,
};
const OTHER_DWELL_MS = 900;
const WORK_DWELL_MS: Record<WorkItem["kind"], number> = {
  words: 2_200,
  sent: 1_000,
  askedAgain: 1_000,
  decided: 2_200,
};
const LAST_DWELL_MS = 2_500;
/** A silence between entries plays at this many times normal speed, and for at most `SILENCE_MS`. */
const SILENCE_RATE = 60;
const SILENCE_MS = 4_000;

/** The agents in a turn once `event` has happened, each with the tool it called last in that turn. */
function stepWorking(working: Working | null, event: ReplayEvent): Working {
  const next = new Map(working);
  if (event.agent === null) return next;
  if (event.event === "turn_start") next.set(event.agent, null);
  else if (event.event === "turn_end") next.delete(event.agent);
  else if (event.event === "tool") next.set(event.agent, event.tool);
  return next;
}

function dwellOf({ line, work }: ChatItem): number {
  return line === null
    ? WORK_DWELL_MS[work.kind]
    : (DWELL_MS[line.kind] ?? OTHER_DWELL_MS);
}

/**
 * The replay of a session: its message log and its work (`work`) played one
 * entry at a time, each for as long as its kind takes to read, with long
 * silences between entries cut short, and with who was in a turn meanwhile,
 * as the runner reported it.
 * An entry's time is the runner's clock where the runner reported it, and
 * otherwise the server's clock.
 */
export function buildReplay(
  messageLog: readonly MessageLogLine[],
  events: readonly ReplayEvent[],
  pm: string | undefined,
  work: readonly WorkItem[] = [],
): Replay {
  const reportedAt = new Map(
    events.flatMap((event) =>
      event.position === null ? [] : [[event.position, event.at] as const],
    ),
  );
  const logged: { line: MessageLogLine; happenedAt: number }[] = [];
  for (const line of messageLog) {
    const happenedAt = Math.max(
      reportedAt.get(line.position) ?? Date.parse(line.at),
      logged.at(-1)?.happenedAt ?? 0,
    );
    logged.push({ line, happenedAt });
  }
  const lines: ReplayLine[] = [];
  let meetingState = meetingStateOf([], pm);
  let at = 0;
  for (const item of chatItems(logged, work)) {
    const before = lines.at(-1);
    if (before !== undefined) {
      at +=
        dwellOf(before) +
        Math.min(
          SILENCE_MS,
          (item.happenedAt - before.happenedAt) / SILENCE_RATE,
        );
    }
    if (item.line !== null) {
      meetingState = meetingStateOf([item.line], pm, meetingState);
    }
    lines.push({ ...item, at, meetingState });
  }
  const last = lines.at(-1);
  return {
    lines,
    chapters: chaptersOf(lines),
    activity: activityOf(lines, events),
    duration: last === undefined ? 0 : last.at + LAST_DWELL_MS,
  };
}

function chaptersOf(lines: readonly ReplayLine[]): ReplayChapter[] {
  const chapters: ReplayChapter[] = [];
  lines.forEach(({ meetingState }, index) => {
    const current = chapters.at(-1);
    if (current === undefined || current.meeting !== meetingState.meeting) {
      chapters.push({
        meeting: meetingState.meeting,
        from: index,
        to: index + 1,
      });
    } else current.to = index + 1;
  });
  return chapters;
}

function activityOf(
  lines: readonly ReplayLine[],
  events: readonly ReplayEvent[],
): Replay["activity"] {
  const activity: Replay["activity"][number][] = [];
  const moments = [
    ...events.map((event) => ({ when: event.at, event, kind: null })),
    ...lines.flatMap(({ line, happenedAt }) =>
      line === null ? [] : [{ when: happenedAt, event: null, kind: line.kind }],
    ),
  ].sort((a, b) => a.when - b.when);
  let working: Working | null = null;
  let subagents: Subagents = {};
  let contexts: Contexts = {};
  let processStartedAt: string | null = null;
  for (const { when, event, kind } of moments) {
    if (event === null) {
      if (!PROCESS_ENDS.has(kind) || working === null) continue;
      working = null;
      subagents = {};
    } else {
      const sameProcess = event.processStartedAt === processStartedAt;
      working = stepWorking(sameProcess ? working : null, event);
      subagents = stepSubagents(sameProcess ? subagents : {}, event);
      if (!sameProcess) contexts = {};
      if (event.agent !== null && event.context !== null) {
        contexts = { ...contexts, [event.agent]: event.context };
      }
      processStartedAt = event.processStartedAt;
    }
    activity.push({ at: playedAt(lines, when), working, subagents, contexts });
  }
  return activity;
}

/** When the replay reaches the instant `when`. */
function playedAt(lines: readonly ReplayLine[], when: number): number {
  const next = lines.findIndex((line) => line.happenedAt > when);
  if (next === 0) return 0;
  const before = next === -1 ? lines.at(-1) : lines[next - 1];
  if (before === undefined) return 0;
  if (next === -1) return before.at;
  const after = lines[next];
  return (
    before.at +
    ((when - before.happenedAt) / (after.happenedAt - before.happenedAt)) *
      (after.at - before.at)
  );
}

/** The instant that the replay shows at replay time `at`, worked out between the entries on either side. Null once the replay has ended, when everything has happened. */
export function instantAt(replay: Replay, at: number): number | null {
  const { lines } = replay;
  if (at >= replay.duration) return null;
  const index = lastAt(lines, at);
  if (index === -1) return lines.at(0)?.happenedAt ?? null;
  const before = lines[index];
  const after = lines.at(index + 1);
  if (after === undefined || after.at === before.at) return before.happenedAt;
  return (
    before.happenedAt +
    ((at - before.at) / (after.at - before.at)) *
      (after.happenedAt - before.happenedAt)
  );
}

/** The index of the last of `moments` at or before `at`, -1 before the first. */
export function lastAt(moments: readonly { at: number }[], at: number): number {
  let low = 0;
  let high = moments.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (moments[middle].at <= at) low = middle + 1;
    else high = middle;
  }
  return low - 1;
}

/** How full each agent's context window is at `at`, by agent. */
export function contextsAt(replay: Replay, at: number): Contexts {
  const index = lastAt(replay.activity, at);
  return index === -1 ? {} : replay.activity[index].contexts;
}

/** The sub-agents at work at `at`. */
export function subagentsAt(replay: Replay, at: number): Subagents {
  const index = lastAt(replay.activity, at);
  return index === -1 ? {} : replay.activity[index].subagents;
}

/** The most sub-agents at work at one time. */
export function mostSubagents(replay: Replay): number {
  return replay.activity.reduce(
    (most, { subagents }) => Math.max(most, Object.keys(subagents).length),
    0,
  );
}

/** Who is in a turn at `at`; null when it is not known. */
export function workingAt(replay: Replay, at: number): Working | null {
  const index = lastAt(replay.activity, at);
  return index === -1 ? null : replay.activity[index].working;
}
