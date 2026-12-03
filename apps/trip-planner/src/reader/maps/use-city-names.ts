import { useEffect, useEffectEvent, useSyncExternalStore } from "react";
import type { Trip } from "#src/trips/types.ts";
import { loadGoogleMaps } from "./load-google-maps.ts";
import type { TripCity } from "./trip-cities.ts";

const SEARCH_RADIUS_M = 10_000;

// In memory only: of what Google returns for a place, its policy lets a
// client store the coordinates and no name.
let names: ReadonlyMap<string, string> = new Map();
const asked = new Set<string>();
const listeners = new Set<() => void>();

const keyOf = (city: TripCity, language: string) => `${language}:${city.key}`;

async function askName(key: string, city: TripCity, language: string) {
  if (asked.has(key)) return;
  asked.add(key);
  try {
    await loadGoogleMaps();
    const { Place, SearchNearbyRankPreference } =
      await google.maps.importLibrary("places");
    const { places } = await Place.searchNearby({
      fields: ["displayName"],
      locationRestriction: { center: city.center, radius: SEARCH_RADIUS_M },
      includedTypes: ["locality"],
      maxResultCount: 1,
      rankPreference: SearchNearbyRankPreference.POPULARITY,
      language,
    });
    const name = places.at(0)?.displayName;
    if (!name) return;
    names = new Map(names).set(key, name);
    for (const listener of listeners) listener();
  } catch {
    // The city then goes by its days.
    asked.delete(key);
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * The name of each city: the one that the trip itself uses, else Google's
 * name for the town in the middle of it, in the language of the trip. Null
 * until there is one. Google is asked only when `isWanted`.
 */
export function useCityNames(
  trip: Trip,
  cities: TripCity[],
  isWanted: boolean,
): (city: TripCity) => string | null {
  const language = trip.language === "zh" ? "zh-CN" : "en";
  const known = useSyncExternalStore(
    subscribe,
    () => names,
    () => names,
  );
  const unnamed = cities.filter((city) => city.name === null);
  const askAll = useEffectEvent(() => {
    for (const city of unnamed) {
      void askName(keyOf(city, language), city, language);
    }
  });
  const unnamedKey = unnamed.map((city) => keyOf(city, language)).join("\n");
  useEffect(() => {
    if (isWanted) askAll();
  }, [isWanted, unnamedKey]);

  return (city) => city.name ?? known.get(keyOf(city, language)) ?? null;
}
