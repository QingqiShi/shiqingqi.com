"use client";

import { createContext, use, useEffect, useState, type ReactNode } from "react";
import type { LatLng, TripLocations } from "#src/places/types.ts";

/** Where the trip has one place. */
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

// Browsers once kept the coordinates of each place here. Google lets them
// stay for 30 days, and nothing else removes them now.
function forgetOldLocations() {
  for (const key of storedKeys()) {
    if (key.startsWith(OLD_STORAGE_PREFIX)) localStorage.removeItem(key);
  }
}

/**
 * Where the places of the trip are, as the server stored them for every
 * reader. A change that lands brings the places that it added, before the
 * page itself comes again; a newer answer wins until it does.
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

/** Where each place of the trip is, by the text that finds it. */
export function usePlaceStatusOf(): (query: string) => PlaceStatus {
  const locations = use(LocationsContext);
  return (query) => {
    if (!Object.hasOwn(locations, query)) return UNLOCATED;
    const location = locations[query];
    return location === null ? MISSING : { kind: "found", location };
  };
}

/** Takes in the places that the answer of a change or a read brings. */
export function useAddTripLocations(): (more: TripLocations) => void {
  return use(AddLocationsContext);
}
