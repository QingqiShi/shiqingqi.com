import { tonightsLodging } from "#src/trip-page/tonights-lodging.ts";
import { findItem, findEvent } from "#src/trips/ops/find-item.ts";
import { isPlacedItem } from "#src/trips/ops/op-schema.ts";
import type { Trip } from "#src/trips/types.ts";
import { pinSource, type PinSource } from "./trip-pin-sources.ts";

/**
 * The pin sources for the map of one day, from the ids of its places. An id
 * that is no longer in the trip is skipped. Tonight's lodging belongs to the
 * map's day, even when an earlier day holds it.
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
