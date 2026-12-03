import { buildDayFeed } from "#src/reader/day-feed/build-day-feed.ts";
import { lodgingQuery, tonightBeds } from "#src/reader/tonight-beds.ts";
import type { MomentTime, Trip } from "#src/trips/types.ts";
import type { PlaceCategory } from "./place-category.ts";
import type { PlaceStatus } from "./request-place-lookups.ts";

export type PinKind = "place" | "dining" | "lodging";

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
  isToday: boolean;
}

/**
 * What a day's map of places shows: nothing; the pins found so far while
 * other places are still being looked up; or every pin. `missing` names the
 * day's own places that Google does not know. While waiting, a day with
 * places of its own keeps the room for its map.
 */
type DayMapView =
  | { kind: "hidden" }
  | { kind: "waiting"; pins: MapPin[]; missing: string[]; keepsRoom: boolean }
  | { kind: "ready"; pins: MapPin[]; missing: string[] };

const NEARBY_KM = 50;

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
    const source = (
      kind: PinKind,
      item: { query: string; name: string },
      moment?: { id: string; time: MomentTime },
    ): PinSource => ({
      query: item.query,
      name: item.name,
      kind,
      dayIndex,
      momentId: moment?.id,
      time: moment?.time,
    });
    return [
      ...buildDayFeed(day).flatMap((moment) => [
        ...moment.places.map((place) => source("place", place, moment)),
        ...moment.dining.map((dining) => source("dining", dining, moment)),
      ]),
      ...day.places.map((place) => source("place", place)),
      ...day.dining.map((dining) => source("dining", dining)),
      ...tonightBeds(day, byId).map((lodging) =>
        source("lodging", { query: lodgingQuery(lodging), name: lodging.name }),
      ),
    ];
  });
}

function distanceKm(a: LatLng, b: LatLng) {
  const toRad = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

const CATEGORY_OF_KIND = {
  lodging: "hotel",
  dining: "food",
} satisfies Partial<Record<PinKind, PlaceCategory>>;

/**
 * The pins of one day's map: the day's own, and every other pin of the trip
 * within 50 km of where the day happens. That is the day's own places and
 * places to eat; on a day with none, tonight's bed; on a day with no bed
 * either, last night's. One query is one pin, and the day's own copy wins,
 * else the copy of the nearest day.
 */
function dayMapPins(
  sources: PinSource[],
  statusOf: (query: string) => PlaceStatus,
  dayIndex: number,
): MapPin[] {
  const located = sources.flatMap((source): MapPin[] => {
    const status = statusOf(source.query);
    if (status.kind !== "found") return [];
    const { lat, lng, category } = status.place;
    return [
      {
        ...source,
        location: { lat, lng },
        category:
          source.kind === "place" ? category : CATEGORY_OF_KIND[source.kind],
        isToday: source.dayIndex === dayIndex,
      },
    ];
  });
  const own = located.filter((pin) => pin.isToday);
  const ownPlaces = own.filter((pin) => pin.kind !== "lodging");
  const lastNight = located.filter(
    (pin) => pin.dayIndex === dayIndex - 1 && pin.kind === "lodging",
  );
  const ownBeds = own.filter((pin) => pin.kind === "lodging");
  const anchors =
    ownPlaces.length > 0 ? ownPlaces : ownBeds.length > 0 ? ownBeds : lastNight;

  const byQuery = new Map<string, MapPin>();
  const distanceInDays = (pin: MapPin) => Math.abs(pin.dayIndex - dayIndex);
  for (const pin of located) {
    const shows =
      pin.isToday ||
      anchors.some(
        (anchor) => distanceKm(anchor.location, pin.location) <= NEARBY_KM,
      );
    if (!shows) continue;
    const held = byQuery.get(pin.query);
    if (!held || distanceInDays(pin) < distanceInDays(held)) {
      byQuery.set(pin.query, pin);
    }
  }
  return [...byQuery.values()];
}

/**
 * What one day's map of places shows, from where Google is with each query.
 * A day with places of its own keeps the room for the map while they are
 * looked up, and gives it up when Google finds none of them. Otherwise the
 * map shows, once every query has an answer, when it has a place or a place
 * to eat on it: a bed alone is not worth a map.
 */
export function dayMapView(
  sources: PinSource[],
  statusOf: (query: string) => PlaceStatus,
  dayIndex: number,
): DayMapView {
  const own = sources.filter((source) => source.dayIndex === dayIndex);
  const ownPlaces = own.filter((source) => source.kind !== "lodging");
  const ownStatuses = ownPlaces.map((source) => statusOf(source.query).kind);
  if (
    ownStatuses.length > 0 &&
    !ownStatuses.includes("pending") &&
    !ownStatuses.includes("found")
  ) {
    return { kind: "hidden" };
  }
  const pins = dayMapPins(sources, statusOf, dayIndex);
  const missing = [
    ...new Set(
      own
        .filter((source) => statusOf(source.query).kind === "missing")
        .map((source) => source.name),
    ),
  ];
  const isAnswered = sources.every(
    (source) => statusOf(source.query).kind !== "pending",
  );
  if (!isAnswered) {
    return { kind: "waiting", pins, missing, keepsRoom: ownPlaces.length > 0 };
  }
  return pins.some((pin) => pin.kind !== "lodging")
    ? { kind: "ready", pins, missing }
    : { kind: "hidden" };
}
