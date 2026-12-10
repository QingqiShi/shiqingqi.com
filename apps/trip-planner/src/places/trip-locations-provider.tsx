"use client";

import { createContext, use, useEffect, useState, type ReactNode } from "react";
import type { LatLng, TripLocations } from "#src/places/types.ts";

/** What is known about the location of one place of the trip. */
export type PlaceStatus =
  | { kind: "found"; location: LatLng }
  /** Google does not know it. */
  | { kind: "missing" }
  /** The server has not looked it up yet. */
  | { kind: "unlocated" };

const UNLOCATED: PlaceStatus = { kind: "unlocated" };
const MISSING: PlaceStatus = { kind: "missing" };

const LocationsContext = createContext<TripLocations>({});
const AddLocationsContext = createContext<(more: TripLocations) => void>(
  () => undefined,
);

const OLD_STORAGE_PREFIX = "trip-place:";

function storedKeys(): string[] {
  try {
    return Array.from({ length: localStorage.length }, (_, index) =>
      localStorage.key(index),
    ).filter((key) => key !== null);
  } catch {
    return [];
  }
}

// Browsers once stored each place's coordinates in localStorage under this
// prefix. Google allows storing them for 30 days at most, and nothing else
// clears them now.
function forgetOldLocations() {
  for (const key of storedKeys()) {
    if (key.startsWith(OLD_STORAGE_PREFIX)) localStorage.removeItem(key);
  }
}

/**
 * The locations of the trip's places, as the server stored them for all
 * readers. When a change is applied, its response carries the places that it
 * added, before the page is fetched again. Until then, the newer response
 * wins.
 */
export function TripLocationsProvider({
  locations,
  children,
}: {
  locations: TripLocations;
  children: ReactNode;
}) {
  const [added, setAdded] = useState<TripLocations>({});
  const [rendered, setRendered] = useState(locations);
  if (rendered !== locations) {
    setRendered(locations);
    setAdded({});
  }
  const [add] = useState(() => (more: TripLocations) => {
    setAdded((known) => ({ ...known, ...more }));
  });

  useEffect(() => {
    forgetOldLocations();
  }, []);

  return (
    <AddLocationsContext value={add}>
      <LocationsContext value={{ ...locations, ...added }}>
        {children}
      </LocationsContext>
    </AddLocationsContext>
  );
}

/** Returns the status of a place, by the query that finds it. */
export function usePlaceStatusOf(): (query: string) => PlaceStatus {
  const locations = use(LocationsContext);
  return (query) => {
    if (!Object.hasOwn(locations, query)) return UNLOCATED;
    const location = locations[query];
    return location === null ? MISSING : { kind: "found", location };
  };
}

/** Adds the places that the response to a change or a read carries. */
export function useAddTripLocations(): (more: TripLocations) => void {
  return use(AddLocationsContext);
}
