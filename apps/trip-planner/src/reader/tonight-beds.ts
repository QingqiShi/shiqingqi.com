import type { Day, Lodging } from "#src/trips/types.ts";

/** The id of the day that holds tonight's bed, through a chain of repeats. */
export function tonightBedDayId(day: Day, byId: Map<string, Day>): string {
  const seen = new Set<string>();
  let current = day;
  while (current.stay.sameAs && !seen.has(current.id)) {
    seen.add(current.id);
    const next = byId.get(current.stay.sameAs.dayId);
    if (!next) return current.stay.sameAs.dayId;
    current = next;
  }
  return current.id;
}

/** Tonight's beds: the booked ones when any is booked, else every option. */
export function tonightBeds(day: Day, byId: Map<string, Day>): Lodging[] {
  const lodging = byId.get(tonightBedDayId(day, byId))?.stay.lodging ?? [];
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
