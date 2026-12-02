import type { RecordLine } from "../views/load-meeting.ts";

export type RoomEntry = Pick<RecordLine, "seat" | "kind" | "toSeats">;

/** What the room shows that lasts beyond one entry. */
export interface RoomState {
  /** True from the portfolio manager's speech to the table until its next work note, which the runner writes when the turn that holds the meeting ends. */
  meeting: boolean;
  /** The seats with a hand up, in the order the hands went up. */
  hands: readonly string[];
}

const EMPTY_ROOM: RoomState = {
  meeting: false,
  hands: [],
};

const RUN_BOUNDARIES = new Set(["opened", "resumed", "interrupted", "closed"]);

/** The room after one more entry; `chair` is the portfolio manager's seat id. */
function stepRoom(
  room: RoomState,
  entry: RoomEntry,
  chair: string | undefined,
): RoomState {
  const without = (seat: string | undefined) =>
    room.hands.filter((id) => id !== seat);
  switch (entry.kind) {
    case "said":
      return {
        ...room,
        meeting: room.meeting || entry.seat === chair,
        hands: without(entry.seat),
      };
    case "note":
      return entry.seat === chair
        ? { ...room, meeting: false, hands: [] }
        : room;
    case "hand":
      return room.hands.includes(entry.seat)
        ? room
        : { ...room, hands: [...room.hands, entry.seat] };
    case "hand_down":
      return { ...room, hands: without(entry.seat) };
    case "dismissed":
      return { ...room, hands: without(entry.toSeats[0]) };
    default:
      return RUN_BOUNDARIES.has(entry.kind)
        ? { ...room, meeting: false, hands: [] }
        : room;
  }
}

/** The room after every entry of `entries`, in order. */
export function roomOf(
  entries: readonly RoomEntry[],
  chair: string | undefined,
  from: RoomState = EMPTY_ROOM,
): RoomState {
  return entries.reduce((room, entry) => stepRoom(room, entry, chair), from);
}
