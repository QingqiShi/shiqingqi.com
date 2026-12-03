import { buildDayFeed } from "#src/reader/day-feed/build-day-feed.ts";
import { lodgingQuery, tonightBeds } from "#src/reader/tonight-beds.ts";
import type { PlacedItem } from "#src/trips/ops/op-schema.ts";
import type { MomentTime, Trip } from "#src/trips/types.ts";
import type { PlaceCategory } from "./place-category.ts";

export type PinKind = PlacedItem["type"];

/** Something of one day of the trip that can stand on a map. */
export interface PinSource {
  query: string;
  name: string;
  kind: PinKind;
  dayIndex: number;
  /** The moment that holds it. A loose place, dining or bed has none. */
  momentId?: string;
  time?: MomentTime;
}

export interface LatLng {
  lat: number;
  lng: number;
}

export interface MapPin extends PinSource {
  location: LatLng;
  category: PlaceCategory;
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
    dayIndex,
    momentId: moment?.id,
    time: moment?.time,
  };
}

// React Compiler does not keep this pass between the renders that each
// answer from Google causes, so it is kept here for as long as the trip is.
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
