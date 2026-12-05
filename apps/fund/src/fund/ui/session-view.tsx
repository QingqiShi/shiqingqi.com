"use client";

import { useState, type ReactNode } from "react";
import { roomOf } from "../record/room-of.ts";
import type { LiveActivity } from "../views/load-live-activity.ts";
import type { ReplaySeat } from "../views/load-live-record.ts";
import type { RecordLine } from "../views/load-meeting.ts";
import type { ReplayEvent } from "../views/load-replay-events.ts";
import {
  buildReplay,
  instantAt,
  lastAt,
  workingAt,
  type Replay,
} from "./build-replay.ts";
import { LiveBadge, QuietNotice } from "./live-status.tsx";
import { ReplayControls } from "./replay-controls.tsx";
import { SessionStage } from "./session-stage.tsx";
import { useLiveSession } from "./use-live-session.ts";
import { usePlayback } from "./use-playback.ts";

const NOW_MS = 5_000;

function teamAt(seats: readonly ReplaySeat[], at: string): ReplaySeat[] {
  return seats.filter(
    (seat) =>
      (seat.role !== "analyst" || seat.createdAt <= at) &&
      (seat.dismissedAt === null || seat.dismissedAt > at),
  );
}

interface SessionProps {
  /** The page's header, which the stage sets over the top of the room. */
  header: ReactNode;
  meetingId: string;
  record: RecordLine[];
  seats: ReplaySeat[];
  /** Null when the session is over. */
  live: { orders: string; activity: LiveActivity | null } | null;
}

/**
 * A session to watch: live while it runs, and played again once it is over.
 * Both stand on one stage, so that a reader who is in the middle of the chat
 * when the session ends keeps their place.
 */
export function SessionView({
  events,
  ...session
}: SessionProps & { events: ReplayEvent[] }) {
  const chair = session.seats.find((seat) => seat.role === "pm")?.id;
  const replay =
    session.live === null ? buildReplay(session.record, events, chair) : null;
  const atMost = replay?.lines.reduce(
    (most, { line }) => Math.max(most, teamAt(session.seats, line.at).length),
    0,
  );
  return (
    <SessionScreen {...session} chair={chair} replay={replay} atMost={atMost} />
  );
}

function SessionScreen({
  header,
  meetingId,
  record,
  seats,
  live,
  chair,
  replay,
  atMost,
}: SessionProps & {
  chair: string | undefined;
  replay: Replay | null;
  atMost: number | undefined;
}) {
  const now = useLiveSession({
    meetingId,
    record,
    after: record.at(-1)?.position ?? 0,
    seats,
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
        meetingId={meetingId}
        header={header}
        seats={now.seats}
        team={now.seats.filter((seat) => !seat.dismissed)}
        entries={now.shown.map((line) => ({
          line,
          happenedAt: Date.parse(line.at),
        }))}
        room={roomOf(now.shown, chair)}
        now={now.now}
        working={now.working}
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
      meetingId={meetingId}
      until={player.ended ? null : instantAt(replay, player.position)}
      header={header}
      seats={seats}
      team={teamAt(seats, shown.line.at)}
      atMost={atMost}
      entries={replay.lines.slice(0, index + 1)}
      room={shown.room}
      now={happensNow ? shown.line : null}
      working={workingAt(replay, player.position)}
      onReading={player.hold}
    >
      <ReplayControls replay={replay} player={player} index={index} />
    </SessionStage>
  );
}
