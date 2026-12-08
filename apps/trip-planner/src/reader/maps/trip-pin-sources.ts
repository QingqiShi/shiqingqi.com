import type { LatLng } from "#src/places/types.ts";
import { buildDayFeed } from "#src/reader/day-feed/build-day-feed.ts";
import { lodgingQuery, tonightBeds } from "#src/reader/tonight-beds.ts";
import type { PlacedItem } from "#src/trips/ops/op-schema.ts";
import type { PlaceCategory } from "#src/trips/place-categories.ts";
import type { MomentTime, Trip } from "#src/trips/types.ts";

export type PinKind = PlacedItem["type"];

/** What a pin shows: the category of a place, food for a place to eat, a bed for a lodging. */
export type PinCategory = PlaceCategory | "hotel";

/** Something of one day of the trip that can stand on a map. */
export interface PinSource {
  query: string;
  name: string;
  kind: PinKind;
  category: PinCategory;
  dayIndex: number;
  /** The moment that holds it. A loose place, dining or bed has none. */
  momentId?: string;
  time?: MomentTime;
}

export interface MapPin extends PinSource {
  location: LatLng;
}

function categoryOf(item: PlacedItem): PinCategory {
  switch (item.type) {
    case "place":
      return item.category ?? "other";
    case "dining":
      return "food";
    case "lodging":
      return "hotel";
  }
}

export function pinSource(
  item: PlacedItem,
  dayIndex: number,
  moment?: { id: string; time: MomentTime },
): PinSource {
  return {
    query: item.type === "lodging" ? lodgingQuery(item) : item.query,
    name: item.name,
    kind: item.type,
    category: categoryOf(item),
    dayIndex,
    momentId: moment?.id,
    time: moment?.time,
  };
}

// React Compiler does not keep this pass between renders, so it is kept
// here for as long as the trip is.
const sourcesOfTrip = new WeakMap<Trip, PinSource[]>();

/** Every place, place to eat and bed of the trip, by day. */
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
      ...buildDayFeed(day).flatMap((moment) => [
        ...moment.places.map((place) =>
          pinSource({ ...place, type: "place" }, dayIndex, moment),
        ),
        ...moment.dining.map((dining) =>
          pinSource({ ...dining, type: "dining" }, dayIndex, moment),
        ),
      ]),
      ...day.places.map((place) =>
        pinSource({ ...place, type: "place" }, dayIndex),
      ),
      ...day.dining.map((dining) =>
        pinSource({ ...dining, type: "dining" }, dayIndex),
      ),
      ...tonightBeds(day, byId).map((lodging) =>
        pinSource({ ...lodging, type: "lodging" }, dayIndex),
      ),
    ];
  });
}
