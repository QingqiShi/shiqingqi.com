import type { LatLng } from "#src/places/types.ts";
import { buildDayTimeline } from "#src/trip-page/day-timeline/build-day-timeline.ts";
import {
  lodgingQuery,
  tonightsLodging,
} from "#src/trip-page/tonights-lodging.ts";
import type { PlacedItem } from "#src/trips/ops/op-schema.ts";
import type { PlaceCategory } from "#src/trips/place-categories.ts";
import type { EventTime, Trip } from "#src/trips/types.ts";

export type PinKind = PlacedItem["type"];

/** What a pin shows: the category of a place, food for a place to eat, a lodging for a lodging. */
export type PinCategory = PlaceCategory | "hotel";

/** A place, place to eat or lodging of one day of the trip that can be pinned on a map. */
export interface PinSource {
  query: string;
  name: string;
  kind: PinKind;
  category: PinCategory;
  dayIndex: number;
  /** The event that holds it. A loose place, restaurant or lodging has none. */
  eventId?: string;
  time?: EventTime;
}

export interface MapPin extends PinSource {
  location: LatLng;
}

function categoryOf(item: PlacedItem): PinCategory {
  switch (item.type) {
    case "place":
      return item.category ?? "other";
    case "restaurant":
      return "food";
    case "lodging":
      return "hotel";
  }
}

export function pinSource(
  item: PlacedItem,
  dayIndex: number,
  event?: { id: string; time: EventTime },
): PinSource {
  return {
    query: item.type === "lodging" ? lodgingQuery(item) : item.query,
    name: item.name,
    kind: item.type,
    category: categoryOf(item),
    dayIndex,
    eventId: event?.id,
    time: event?.time,
  };
}

// React Compiler does not keep the result of this pass between renders, so it
// is cached here for as long as the trip object lives.
const sourcesOfTrip = new WeakMap<Trip, PinSource[]>();

/** Every place, place to eat and lodging of the trip, by day. */
export function tripPinSources(trip: Trip): PinSource[] {
  const known = sourcesOfTrip.get(trip);
  if (known) return known;
  const sources = allPinSources(trip);
  sourcesOfTrip.set(trip, sources);
  return sources;
}

function allPinSources(trip: Trip): PinSource[] {
  const byId = new Map(trip.days.map((day) => [day.id, day]));
  return trip.days.flatMap((day, dayIndex) => {
    return [
      ...buildDayTimeline(day).flatMap((event) => [
        ...event.places.map((place) =>
          pinSource({ ...place, type: "place" }, dayIndex, event),
        ),
        ...event.restaurants.map((restaurant) =>
          pinSource({ ...restaurant, type: "restaurant" }, dayIndex, event),
        ),
      ]),
      ...day.places.map((place) =>
        pinSource({ ...place, type: "place" }, dayIndex),
      ),
      ...day.restaurants.map((restaurant) =>
        pinSource({ ...restaurant, type: "restaurant" }, dayIndex),
      ),
      ...tonightsLodging(day, byId).map((lodging) =>
        pinSource({ ...lodging, type: "lodging" }, dayIndex),
      ),
    ];
  });
}
