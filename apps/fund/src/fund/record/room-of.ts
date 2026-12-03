import type { RecordEntry } from "../types.ts";

export type RoomEntry = Pick<RecordEntry, "seat" | "kind" | "toSeats">;

/** What the room shows that lasts beyond one entry. */
export interface RoomState {
  /** True from the portfolio manager's first speech to the table until the meeting ends. */
  meeting: boolean;
  /** The seats with a hand up, in the order the hands went up. */
  hands: readonly string[];
  /** The record says where the meeting begins, and so where it ends. In the records before that, the portfolio manager's next work note ends it. */
  opened?: boolean;
  /** How the session stopped, until it is carried on. */
  over?: "closed" | "interrupted";
}

const EMPTY_ROOM: RoomState = {
  meeting: false,
  hands: [],
};

/** The kinds of the entries from which the room starts anew, whatever was before. */
export const RUN_BOUNDARIES = ["opened", "resumed", "interrupted", "closed"];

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
    case "meeting_start":
      return entry.seat === chair
        ? { ...EMPTY_ROOM, meeting: true, opened: true }
        : room;
    case "note":
      return entry.seat === chair && room.opened !== true ? EMPTY_ROOM : room;
    case "meeting_end":
      return entry.seat === chair ? EMPTY_ROOM : room;
    case "hand":
      return room.hands.includes(entry.seat)
        ? room
        : { ...room, hands: [...room.hands, entry.seat] };
    case "hand_down":
      return { ...room, hands: without(entry.seat) };
    case "dismissed":
      return { ...room, hands: without(entry.toSeats[0]) };
    case "opened":
    case "resumed":
      return EMPTY_ROOM;
    case "interrupted":
    case "closed":
      return { ...EMPTY_ROOM, over: entry.kind };
    default:
      return room;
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
