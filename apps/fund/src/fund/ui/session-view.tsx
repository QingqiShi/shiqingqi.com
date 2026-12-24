"use client";

import { useState, type ReactNode } from "react";
import { meetingStateOf } from "../message-log/meeting-state-of.ts";
import type { LiveEvents } from "../runner-events/load-live-events.ts";
import type { ReplayEvent } from "../runner-events/load-replay-events.ts";
import type { ReplayAgent, RoomAgent } from "../views/load-live-message-log.ts";
import type { MessageLogLine } from "../views/load-team-session.ts";
import { managerAlone, teamAt } from "../views/team-at.ts";
import {
  buildReplay,
  contextsAt,
  instantAt,
  lastAt,
  mostSubagents,
  subagentsAt,
  workingAt,
  type ReplayLine,
} from "./build-replay.ts";
import { LiveBadge, QuietNotice } from "./live-status.tsx";
import { ReplayControls } from "./replay-controls.tsx";
import { SessionStage } from "./session-stage.tsx";
import { useLiveSession } from "./use-live-session.ts";
import { useLiveWork } from "./use-live-work.ts";
import { usePlayback } from "./use-playback.ts";
import { chatItems, type WorkItem } from "./work-items.ts";

const NOW_MS = 5_000;

interface SessionProps {
  /** The page's header, which the stage shows over the top of the room. */
  header: ReactNode;
  teamSessionId: string;
  messageLog: MessageLogLine[];
  agents: ReplayAgent[];
  /** Null when the session is over. */
  live: { orders: string; events: LiveEvents | null } | null;
  events: ReplayEvent[];
  /** What a manager with no colleagues did in a session that is over. Null when the server could not read it. */
  work: WorkItem[] | null;
}

/** The instant of an entry on the server's clock, where the server stored it. */
function instantOf({ line, happenedAt }: ReplayLine): string {
  return line?.at ?? new Date(happenedAt).toISOString();
}

/** The manager that the page follows by itself: the one of a running session, and of one that is over when the server could not read its work. Null when it has colleagues. */
function followedManager(
  { live, work, agents, messageLog }: SessionProps,
  liveTeam: readonly RoomAgent[],
): string | null {
  if (live !== null) return managerAlone(liveTeam);
  const opened = messageLog.at(0);
  return work === null && opened !== undefined
    ? managerAlone(teamAt(agents, opened.at))
    : null;
}

/**
 * A session to watch: live while it runs, and replayed once it is over. Both
 * use one stage, so that a reader in the middle of the chat when the session
 * ends keeps their place.
 */
export function SessionView(props: SessionProps) {
  const { header, teamSessionId, messageLog, agents, live, events } = props;
  const pm = agents.find((agent) => agent.role === "pm")?.id;
  const now = useLiveSession({
    teamSessionId,
    messageLog,
    after: messageLog.at(-1)?.position ?? 0,
    agents,
    live,
  });
  const liveTeam = now.agents.filter((agent) => !agent.dismissed);
  const alone = followedManager(props, liveTeam);
  const { work, status } = useLiveWork(teamSessionId, alone, now.subagents);
  const replay =
    live === null
      ? buildReplay(messageLog, events, pm, props.work ?? work)
      : null;
  const player = usePlayback(
    replay?.duration ?? 0,
    live === null ? 0 : Infinity,
  );
  const [wasLive, setWasLive] = useState(live !== null);
  if (wasLive !== (live !== null)) {
    setWasLive(live !== null);
    if (live === null) player.toEnd();
  }

  if (replay === null) {
    const entries = chatItems(
      now.shown.map((line) => ({ line, happenedAt: Date.parse(line.at) })),
      work,
    );
    return (
      <SessionStage
        teamSessionId={teamSessionId}
        header={header}
        agents={now.agents}
        team={liveTeam}
        entries={entries}
        fresh={entries.at(-1)?.id ?? null}
        awaitsWork={
          alone !== null &&
          work.length === 0 &&
          !now.ended &&
          status === "ready"
        }
        meetingState={meetingStateOf(now.shown, pm)}
        now={now.now}
        working={now.working}
        contexts={now.contexts}
        subagents={now.subagents}
        over={now.quietMinutes > 0 ? null : <LiveBadge ended={now.ended} />}
      >
        {now.quietMinutes > 0 ? (
          <QuietNotice minutes={now.quietMinutes} />
        ) : null}
      </SessionStage>
    );
  }

  const atMost =
    replay.lines.reduce(
      (most, line) => Math.max(most, teamAt(agents, instantOf(line)).length),
      0,
    ) + mostSubagents(replay);
  const index = Math.max(0, lastAt(replay.lines, player.position));
  const shown = replay.lines[index];
  const happensNow =
    !player.ended &&
    shown.at > player.origin &&
    player.position - shown.at < NOW_MS;
  return (
    <SessionStage
      teamSessionId={teamSessionId}
      until={player.ended ? null : instantAt(replay, player.position)}
      header={header}
      agents={agents}
      team={teamAt(agents, instantOf(shown))}
      atMost={atMost}
      entries={replay.lines.slice(0, index + 1)}
      meetingState={shown.meetingState}
      now={happensNow ? shown.line : null}
      fresh={happensNow ? shown.id : null}
      working={workingAt(replay, player.position)}
      contexts={contextsAt(replay, player.position)}
      subagents={subagentsAt(replay, player.position)}
      onReading={player.hold}
    >
      <ReplayControls replay={replay} player={player} index={index} />
    </SessionStage>
  );
}
