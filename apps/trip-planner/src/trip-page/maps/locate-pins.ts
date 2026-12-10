import type { PlaceStatus } from "#src/places/trip-locations-provider.tsx";
import type { MapPin, PinSource } from "./trip-pin-sources.ts";

/** The pins of the sources whose location Google found. */
export function locatePins(
  sources: PinSource[],
  statusOf: (query: string) => PlaceStatus,
): MapPin[] {
  return sources.flatMap((source) => {
    const status = statusOf(source.query);
    return status.kind === "found"
      ? { ...source, location: status.location }
      : [];
  });
}

/** One pin per query: the first one given. */
export function uniquePins(pins: MapPin[]): MapPin[] {
  const byQuery = new Map<string, MapPin>();
  for (const pin of pins) {
    if (!byQuery.has(pin.query)) byQuery.set(pin.query, pin);
  }
  return [...byQuery.values()];
}

/** The names of the sources that have no pin because Google does not know them. */
export function missingNames(
  sources: PinSource[],
  statusOf: (query: string) => PlaceStatus,
): string[] {
  const missing = sources.filter(
    ({ query }) => statusOf(query).kind === "missing",
  );
  return [...new Set(missing.map((source) => source.name))];
}
