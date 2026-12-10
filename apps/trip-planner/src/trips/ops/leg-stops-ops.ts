import type { DraftOp } from "./apply-ops.ts";
import type { Item } from "./op-schema.ts";

type Leg = Extract<Item, { type: "nav" }>;

/** A stop to append to a leg, or the index of a stop to remove. */
export type StopChange = { add: string } | { remove: number };

/**
 * The ops that append a stop to a leg or remove one. A blank stop adds
 * nothing, an index that is out of range removes nothing, and a leg with no
 * stops left has no list of stops.
 */
export function legStopsOps(leg: Leg, change: StopChange): DraftOp[] {
  const stops = leg.waypoints ?? [];
  let next: string[];
  if ("add" in change) {
    const name = change.add.trim();
    if (name === "") return [];
    next = [...stops, name];
  } else {
    if (change.remove < 0 || change.remove >= stops.length) return [];
    next = stops.filter((_, at) => at !== change.remove);
  }
  return [
    {
      op: "setItem",
      id: leg.id,
      fields: { waypoints: next.length > 0 ? next : null },
    },
  ];
}
