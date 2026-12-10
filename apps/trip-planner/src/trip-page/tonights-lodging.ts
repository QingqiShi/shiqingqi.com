import type { Day, Lodging } from "#src/trips/types.ts";

/** The id of the day that holds tonight's lodging, through a chain of repeats. */
export function lodgingDayId(day: Day, byId: Map<string, Day>): string {
  const seen = new Set<string>();
  let current = day;
  while (current.night.sameLodgingAs && !seen.has(current.id)) {
    seen.add(current.id);
    const next = byId.get(current.night.sameLodgingAs.dayId);
    if (!next) return current.night.sameLodgingAs.dayId;
    current = next;
  }
  return current.id;
}

/** Tonight's lodgings: the booked ones when any is booked, else every option. */
export function tonightsLodging(day: Day, byId: Map<string, Day>): Lodging[] {
  const lodging = byId.get(lodgingDayId(day, byId))?.night.lodging ?? [];
  const booked = lodging.filter((entry) => entry.status === "booked");
  return booked.length > 0 ? booked : lodging;
}

/** What to search Google Maps for to find a lodging. */
export function lodgingQuery(lodging: Lodging): string {
  return (
    lodging.query ??
    [lodging.name, lodging.address]
      .filter((part) => part !== undefined)
      .join(", ")
  );
}
