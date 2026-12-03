"use client";

import * as stylex from "@stylexjs/stylex";
import { Card } from "@tuja/ui/components/card";
import { rhythm } from "@tuja/ui/tokens.stylex";
import type { ReactNode } from "react";
import type { RoomSeat } from "../views/load-live-record.ts";
import type { RecordLine } from "../views/load-meeting.ts";
import { memberLooks } from "./member-looks.ts";
import type { RoomState } from "./room-of.ts";
import { SessionChat, type ChatItem } from "./session-chat.tsx";
import { SessionRoom } from "./session-room.tsx";

const BESIDE = "@container (width >= 44rem)";

const styles = stylex.create({
  frame: { containerType: "inline-size" },
  stage: {
    display: "grid",
    gap: rhythm.item,
    gridTemplateColumns: {
      default: "minmax(0, 1fr)",
      [BESIDE]: "repeat(2, minmax(0, 1fr))",
    },
  },
});

const ROLE_ORDER = ["pm", "risk"];
const NO_ONE: ReadonlyMap<string, string | null> = new Map();

function roleRank(seat: RoomSeat): number {
  const rank = ROLE_ORDER.indexOf(seat.role);
  return rank === -1 ? ROLE_ORDER.length : rank;
}

/**
 * A session as it is watched, live or again: the room, what happens now, the
 * chat, and whatever stands under the room, such as a player.
 */
export function SessionStage({
  seats,
  team,
  entries,
  room,
  now,
  working,
  atMost,
  children,
  onReading,
}: {
  /** Every seat of the fund, oldest first, for how each one looks and is named. */
  seats: readonly RoomSeat[];
  /** The seats on the team now. */
  team: readonly RoomSeat[];
  entries: readonly ChatItem[];
  room: RoomState;
  /** The entry being shown as happening now. */
  now: RecordLine | null;
  /** The seats in a turn, each with the tool it called last; null when it is not known. */
  working: ReadonlyMap<string, string | null> | null;
  /** The largest team the session reaches, for a room of one height. */
  atMost?: number;
  /** What stands under the room. */
  children: ReactNode;
  /** Whether the reader has a message open. */
  onReading?: (reading: boolean) => void;
}) {
  const looks = memberLooks(seats);
  return (
    <div css={styles.frame}>
      <div css={styles.stage}>
        <Card padding="sm">
          <SessionRoom
            seats={[...team].sort((a, b) => roleRank(a) - roleRank(b))}
            looks={looks}
            room={room}
            now={now}
            working={working ?? NO_ONE}
            activityKnown={working !== null}
            atMost={atMost}
          />
          {children}
        </Card>
        <SessionChat
          entries={entries}
          looks={looks}
          seats={seats}
          fresh={now?.id ?? null}
          onOpenChange={onReading}
        />
      </div>
    </div>
  );
}
