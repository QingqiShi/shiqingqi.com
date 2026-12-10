import { tonightsLodging } from "#src/trip-page/tonights-lodging.ts";
import { findItem, findEvent } from "#src/trips/ops/find-item.ts";
import { isPlacedItem } from "#src/trips/ops/op-schema.ts";
import type { Trip } from "#src/trips/types.ts";
import { pinSource, type PinSource } from "./trip-pin-sources.ts";

/**
 * The places that a map of a day names. One that has left the trip is left
 * out, and tonight's lodging is of that day also when an earlier night holds it.
 */
export function placesMapSources(
  trip: Trip,
  mapDayIndex: number,
  placeIds: readonly string[],
): PinSource[] {
  const byId = new Map(trip.days.map((day) => [day.id, day]));
  const lodgings = new Set(
    tonightsLodging(trip.days[mapDayIndex], byId).map((lodging) => lodging.id),
  );
  return placeIds.flatMap((id) => {
    const found = findItem(trip, id);
    if (!found || !isPlacedItem(found.item)) return [];
    const holder =
      "eventId" in found.place
        ? findEvent(trip, found.place.eventId)
        : undefined;
    const dayId = "dayId" in found.place ? found.place.dayId : holder?.day.id;
    return pinSource(
      found.item,
      lodgings.has(id)
        ? mapDayIndex
        : trip.days.findIndex((day) => day.id === dayId),
      holder?.event,
    );
  });
}
