"use client";

import { useState } from "react";
import type { LiveActivity } from "../views/load-live-activity.ts";
import type { ReplaySeat } from "../views/load-live-record.ts";
import type { RecordLine } from "../views/load-meeting.ts";
import type { ReplayEvent } from "../views/load-replay-events.ts";
import { buildReplay, lastAt, workingAt, type Replay } from "./build-replay.ts";
import { LiveStatus } from "./live-status.tsx";
import { ReplayControls } from "./replay-controls.tsx";
import { roomOf } from "./room-of.ts";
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
  const now = useLiveSession({ meetingId, record, seats, live });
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
    const quietMinutes = now.ended ? 0 : (now.activity?.quietMinutes ?? 0);
    return (
      <SessionStage
        seats={now.seats}
        team={now.seats.filter((seat) => !seat.dismissed)}
        entries={now.shown.map((line) => ({
          line,
          happenedAt: Date.parse(line.at),
        }))}
        room={roomOf(now.shown, chair)}
        now={now.now}
        working={
          now.activity === null || now.ended || quietMinutes > 0
            ? null
            : new Map(
                now.activity.working.map(({ seat, tool }) => [seat, tool]),
              )
        }
      >
        <LiveStatus ended={now.ended} quietMinutes={quietMinutes} />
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
