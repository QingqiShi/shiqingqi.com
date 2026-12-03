import type { Day, Trip } from "#src/trips/types.ts";
import { locatePins, uniquePins } from "./locate-pins.ts";
import type { PlaceStatus } from "./request-place-lookups.ts";
import {
  tripPinSources,
  type LatLng,
  type MapPin,
} from "./trip-pin-sources.ts";

/** The places and places to eat of the trip around one city, with its beds. */
export interface TripCity {
  /** The query of its first pin, which stays while later pins are found. */
  key: string;
  /** The city as the days of the trip call it, when they agree on a name. */
  name: string | null;
  /** The pin in the middle of the others. */
  center: LatLng;
  /** The days that have a place or a place to eat here. */
  dayIndexes: number[];
  pins: MapPin[];
  /** The pins that the map starts on. A far one would make the rest a blot. */
  core: MapPin[];
}

const CITY_KM = 50;
const CORE_KM = 12;

/** The distance between two points, as the crow flies. */
function distanceKm(a: LatLng, b: LatLng) {
  const toRad = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

const NAME_SEPARATORS = /\s*(?:→|↔|⇄|->|·|•|\||\/|[,，、;；]|[()（）])\s*/;

function placeNames(day: Day): Set<string> {
  return new Set(
    [day.title, day.route]
      .flatMap((text) => text?.split(NAME_SEPARATORS) ?? [])
      .map((name) => name.trim())
      .filter((name) => name !== ""),
  );
}

/** The name that most of the days here, and two at least, share alone. */
function sharedName(days: Day[]): string | null {
  const counts = new Map<string, number>();
  for (const day of days) {
    for (const name of placeNames(day)) {
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
  }
  const most = Math.max(0, ...counts.values());
  const names = [...counts].filter(([, count]) => count === most);
  return most >= 2 && most * 2 >= days.length && names.length === 1
    ? names[0][0]
    : null;
}

interface Group {
  pins: MapPin[];
  /** For each pin, the sum of its distances to the others. */
  sums: number[];
  middle: LatLng;
}

function addTo(group: Group, pin: MapPin) {
  const distances = group.pins.map((other) =>
    distanceKm(other.location, pin.location),
  );
  group.pins.push(pin);
  group.sums = [
    ...group.sums.map((sum, index) => sum + distances[index]),
    distances.reduce((sum, distance) => sum + distance, 0),
  ];
  const middle = group.sums.indexOf(Math.min(...group.sums));
  group.middle = group.pins[middle].location;
}

function coreOf(pins: MapPin[], center: LatLng): MapPin[] {
  const core = pins.filter(
    (pin) => distanceKm(pin.location, center) <= CORE_KM,
  );
  return core.length * 2 >= pins.length ? core : pins;
}

/**
 * The pins of the trip by city, in the order of the trip. A pin joins the
 * nearest city within 50 km of its middle, else it begins a city. A bed joins
 * a city and never makes one.
 */
export function tripCities(
  trip: Trip,
  statusOf: (query: string) => PlaceStatus,
): TripCity[] {
  const located = locatePins(tripPinSources(trip), statusOf);
  const groups: Group[] = [];
  const nearest = (pin: MapPin) =>
    groups
      .map((group) => ({
        group,
        km: distanceKm(group.middle, pin.location),
      }))
      .filter(({ km }) => km <= CITY_KM)
      .toSorted((a, b) => a.km - b.km)
      .at(0)?.group;

  const daysOfQuery = new Map<string, Set<number>>();
  for (const pin of located) {
    if (pin.kind === "lodging") continue;
    const days = daysOfQuery.get(pin.query);
    if (days) {
      days.add(pin.dayIndex);
      continue;
    }
    daysOfQuery.set(pin.query, new Set([pin.dayIndex]));
    const group = nearest(pin);
    if (group) {
      addTo(group, pin);
    } else {
      groups.push({ pins: [pin], sums: [0], middle: pin.location });
    }
  }

  const beds = uniquePins(
    located.filter(
      (pin) => pin.kind === "lodging" && !daysOfQuery.has(pin.query),
    ),
  );

  return groups.map((group) => {
    const dayIndexes = [
      ...new Set(
        group.pins.flatMap((pin) => [...(daysOfQuery.get(pin.query) ?? [])]),
      ),
    ].toSorted((a, b) => a - b);
    const pins = [
      ...group.pins,
      ...beds.filter((bed) => nearest(bed) === group),
    ];
    return {
      key: group.pins[0].query,
      name: sharedName(dayIndexes.map((index) => trip.days[index])),
      center: group.middle,
      dayIndexes,
      pins,
      core: coreOf(pins, group.middle),
    };
  });
}
