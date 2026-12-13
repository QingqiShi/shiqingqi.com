"use client";

import { useState, type ReactNode } from "react";
import { meetingStateOf } from "../message-log/meeting-state-of.ts";
import type { LiveEvents } from "../runner-events/load-live-events.ts";
import type { ReplayEvent } from "../runner-events/load-replay-events.ts";
import type { ReplayAgent } from "../views/load-live-message-log.ts";
import type { MessageLogLine } from "../views/load-team-session.ts";
import {
  buildReplay,
  contextsAt,
  instantAt,
  lastAt,
  mostSubagents,
  subagentsAt,
  workingAt,
  type Replay,
} from "./build-replay.ts";
import { LiveBadge, QuietNotice } from "./live-status.tsx";
import { ReplayControls } from "./replay-controls.tsx";
import { SessionStage } from "./session-stage.tsx";
import { useLiveSession } from "./use-live-session.ts";
import { usePlayback } from "./use-playback.ts";

const NOW_MS = 5_000;

function teamAt(agents: readonly ReplayAgent[], at: string): ReplayAgent[] {
  return agents.filter(
    (agent) =>
      (agent.role !== "analyst" || agent.createdAt <= at) &&
      (agent.dismissedAt === null || agent.dismissedAt > at),
  );
}

interface SessionProps {
  /** The page's header, which the stage shows over the top of the room. */
  header: ReactNode;
  teamSessionId: string;
  messageLog: MessageLogLine[];
  agents: ReplayAgent[];
  /** Null when the session is over. */
  live: { orders: string; events: LiveEvents | null } | null;
}

/**
 * A session to watch: live while it runs, and replayed once it is over. Both
 * use one stage, so that a reader in the middle of the chat when the session
 * ends keeps their place.
 */
export function SessionView({
  events,
  ...session
}: SessionProps & { events: ReplayEvent[] }) {
  const pm = session.agents.find((agent) => agent.role === "pm")?.id;
  const replay =
    session.live === null ? buildReplay(session.messageLog, events, pm) : null;
  const atMost =
    replay === null
      ? undefined
      : replay.lines.reduce(
          (most, { line }) =>
            Math.max(most, teamAt(session.agents, line.at).length),
          0,
        ) + mostSubagents(replay);
  return <SessionScreen {...session} pm={pm} replay={replay} atMost={atMost} />;
}

function SessionScreen({
  header,
  teamSessionId,
  messageLog,
  agents,
  live,
  pm,
  replay,
  atMost,
}: SessionProps & {
  pm: string | undefined;
  replay: Replay | null;
  atMost: number | undefined;
}) {
  const now = useLiveSession({
    teamSessionId,
    messageLog,
    after: messageLog.at(-1)?.position ?? 0,
    agents,
    live,
  });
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
    return (
      <SessionStage
        teamSessionId={teamSessionId}
        header={header}
        agents={now.agents}
        team={now.agents.filter((agent) => !agent.dismissed)}
        entries={now.shown.map((line) => ({
          line,
          happenedAt: Date.parse(line.at),
        }))}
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
      team={teamAt(agents, shown.line.at)}
      atMost={atMost}
      entries={replay.lines.slice(0, index + 1)}
      meetingState={shown.meetingState}
      now={happensNow ? shown.line : null}
      working={workingAt(replay, player.position)}
      contexts={contextsAt(replay, player.position)}
      subagents={subagentsAt(replay, player.position)}
      onReading={player.hold}
    >
      <ReplayControls replay={replay} player={player} index={index} />
    </SessionStage>
  );
}
