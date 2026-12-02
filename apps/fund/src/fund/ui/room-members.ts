import type { RoomSeat } from "../views/load-live-record.ts";
import type { RecordLine } from "../views/load-meeting.ts";
import type { MemberLook } from "./member-looks.ts";
import type { MemberPose } from "./member-sprite.tsx";
import type { BubbleKind } from "./room-bubble.tsx";
import type { RoomState } from "./room-of.ts";

/** A member of the room as the scenes draw it. */
export interface RoomMember {
  id: string;
  look: MemberLook;
  label: string;
  /** What it does now, under its name, while it is in a turn. */
  doing: string | null;
  pose: MemberPose;
  bubble: BubbleKind | null;
  /** Open and lit in a turn, closed out of one, open when the page does not know. */
  laptop: "lit" | "open" | "closed";
  hand: boolean;
  /** It jumps when it acts now, and a little later when a message reaches it. */
  hop: "now" | "later" | null;
  /** Seconds into its loops. */
  phase: number;
}

const TOOL_POSES: Partial<Record<string, BubbleKind>> = {
  bash: "code",
  get_data: "data",
  WebSearch: "search",
  WebFetch: "search",
  send_message: "msg",
  get_status: "book",
  speak: "speak",
};

/** Each member breathes and blinks on its own clock. */
const PHASES = [0, 1.31, 0.57, 2.03, 0.88, 1.66, 0.29, 2.41];

const FALLBACK_LOOK: MemberLook = { tint: "rose", hat: "beret" };

/** An entry that goes as an envelope from its sender to its addressees. */
export function isLetter(entry: RecordLine | null): entry is RecordLine {
  return entry?.kind === "message" || entry?.kind === "report";
}

/** What each member of the team shows at this moment. */
export function roomMembers({
  team,
  looks,
  room,
  now,
  working,
  activityKnown,
  seatLabel,
  toolLabel,
}: {
  team: readonly RoomSeat[];
  looks: ReadonlyMap<string, MemberLook>;
  room: RoomState;
  now: RecordLine | null;
  working: ReadonlyMap<string, string | null>;
  activityKnown: boolean;
  seatLabel: (seat: RoomSeat) => string;
  toolLabel: (tool: string | null) => string;
}): RoomMember[] {
  const hands = new Set(room.hands);
  const addressees = new Set(isLetter(now) ? now.toSeats : []);
  const speaker = now?.kind === "said" ? now.seat : undefined;
  return team.map((seat, index) => {
    const tool = working.get(seat.id);
    const inTurn = tool !== undefined;
    const busy: BubbleKind | null = inTurn
      ? tool === null
        ? "think"
        : (TOOL_POSES[tool] ?? "other")
      : null;
    const hand = hands.has(seat.id);
    const speaking = seat.id === speaker;
    const bubble = hand ? null : speaking ? "speak" : busy;
    const pose: MemberPose = hand
      ? "hand"
      : (bubble ?? (activityKnown ? "idle" : "neutral"));
    return {
      id: seat.id,
      look: looks.get(seat.id) ?? FALLBACK_LOOK,
      label: seatLabel(seat),
      doing: inTurn ? toolLabel(tool) : null,
      pose,
      bubble,
      laptop: inTurn ? "lit" : activityKnown ? "closed" : "open",
      hand,
      hop:
        now?.seat === seat.id
          ? "now"
          : addressees.has(seat.id)
            ? "later"
            : null,
      phase: PHASES[index % PHASES.length],
    };
  });
}
