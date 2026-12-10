import {
  meetingStateOf,
  type MeetingState,
} from "../message-log/meeting-state-of.ts";
import type { ReplayEvent } from "../views/load-replay-events.ts";
import type { MessageLogLine } from "../views/load-team-session.ts";

type Working = ReadonlyMap<string, string | null>;

/** A moment of the replay at which an entry of the message log is played. */
export interface ReplayLine {
  line: MessageLogLine;
  /** Milliseconds into the replay. */
  at: number;
  /** The instant at which it happened. */
  happenedAt: number;
  /** The meeting state once it has happened. */
  meetingState: MeetingState;
}

/** A part of the session: a meeting, or the work between two of them. */
export interface ReplayChapter {
  meeting: boolean;
  /** The first of its lines and the one after its last. */
  from: number;
  to: number;
}

export interface Replay {
  lines: readonly ReplayLine[];
  chapters: readonly ReplayChapter[];
  /** Who is in a turn from each moment on, by time; null from when it is not known. */
  activity: readonly { at: number; working: Working | null }[];
  duration: number;
}

/** A runner process that begins again starts with no one in a turn, so only the end of one is read here. */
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
const LAST_DWELL_MS = 2_500;
/** A silence plays at this many times its speed, for at most `SILENCE_MS`. */
const SILENCE_RATE = 60;
const SILENCE_MS = 4_000;

/** The agents in a turn after one more event, each with the tool it called last in that turn. */
function stepWorking(working: Working | null, event: ReplayEvent): Working {
  const next = new Map(working);
  if (event.agent === null) return next;
  if (event.event === "turn_start") next.set(event.agent, null);
  else if (event.event === "turn_end") next.delete(event.agent);
  else if (event.event === "tool") next.set(event.agent, event.tool);
  return next;
}

/**
 * A session as a film: its message log one entry at a time, each for as long as
 * its kind takes to see, the silences between them cut short, and who was
 * busy meanwhile as the runner reported it. An entry is placed by the
 * runner's clock where the runner reported it, and else by the site's.
 */
export function buildReplay(
  messageLog: readonly MessageLogLine[],
  events: readonly ReplayEvent[],
  pm: string | undefined,
): Replay {
  const reportedAt = new Map(
    events.flatMap((event) =>
      event.position === null ? [] : [[event.position, event.at] as const],
    ),
  );
  const lines: ReplayLine[] = [];
  let meetingState: MeetingState | undefined;
  let at = 0;
  for (const line of messageLog) {
    const before = lines.at(-1);
    const happenedAt = Math.max(
      reportedAt.get(line.position) ?? Date.parse(line.at),
      before?.happenedAt ?? 0,
    );
    if (before !== undefined) {
      at +=
        (DWELL_MS[before.line.kind] ?? OTHER_DWELL_MS) +
        Math.min(SILENCE_MS, (happenedAt - before.happenedAt) / SILENCE_RATE);
    }
    meetingState = meetingStateOf([line], pm, meetingState);
    lines.push({ line, at, happenedAt, meetingState });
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
  const activity: { at: number; working: Working | null }[] = [];
  const moments = [
    ...events.map((event) => ({ when: event.at, event, kind: null })),
    ...lines.map(({ line, happenedAt }) => ({
      when: happenedAt,
      event: null,
      kind: line.kind,
    })),
  ].sort((a, b) => a.when - b.when);
  let working: Working | null = null;
  let processStartedAt: string | null = null;
  for (const { when, event, kind } of moments) {
    if (event === null) {
      if (!PROCESS_ENDS.has(kind) || working === null) continue;
      working = null;
    } else {
      working = stepWorking(
        event.processStartedAt === processStartedAt ? working : null,
        event,
      );
      processStartedAt = event.processStartedAt;
    }
    activity.push({ at: playedAt(lines, when), working });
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

/** The instant that the replay shows at `at`, between the instants of the entries on either side; null from the end on, when everything has happened. */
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

/** Who is in a turn at `at`; null when it is not known. */
export function workingAt(replay: Replay, at: number): Working | null {
  const index = lastAt(replay.activity, at);
  return index === -1 ? null : replay.activity[index].working;
}
