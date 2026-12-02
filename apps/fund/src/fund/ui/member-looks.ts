import type { RoomSeat } from "../views/load-live-record.ts";

export type Tint =
  "cream" | "steel" | "rose" | "sky" | "mint" | "peach" | "lilac" | "lemon";

export type Hat =
  "crown" | "guard" | "beret" | "phones" | "cap" | "beanie" | "sprout" | "bow";

/** How a member of the room looks: Buddy's body in a tint, and a hat. */
export interface MemberLook {
  tint: Tint;
  hat: Hat;
}

const ANALYST_TINTS: readonly Tint[] = [
  "rose",
  "sky",
  "mint",
  "peach",
  "lilac",
  "lemon",
];
const ANALYST_HATS: readonly Hat[] = [
  "beret",
  "phones",
  "cap",
  "beanie",
  "sprout",
  "bow",
];

/**
 * The look of each seat: the portfolio manager's crown, the risk officer's
 * guard cap, and for an analyst a hat and a tint dealt by its place among all
 * the analysts ever hired, so that a dismissal does not change the others.
 * Past the last hat the deal starts again with the tints moved on by one.
 */
export function memberLooks(
  seatsOldestFirst: readonly RoomSeat[],
): ReadonlyMap<string, MemberLook> {
  const analysts = seatsOldestFirst.filter((seat) => seat.role === "analyst");
  return new Map(
    seatsOldestFirst.map((seat): [string, MemberLook] => {
      if (seat.role === "pm") return [seat.id, { tint: "cream", hat: "crown" }];
      if (seat.role === "risk") {
        return [seat.id, { tint: "steel", hat: "guard" }];
      }
      const index = Math.max(0, analysts.indexOf(seat));
      const round = Math.floor(index / ANALYST_HATS.length);
      return [
        seat.id,
        {
          tint: ANALYST_TINTS[(index + round) % ANALYST_TINTS.length],
          hat: ANALYST_HATS[index % ANALYST_HATS.length],
        },
      ];
    }),
  );
}
