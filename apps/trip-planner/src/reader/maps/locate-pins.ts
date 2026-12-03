import type { PlaceCategory } from "./place-category.ts";
import type { PlaceStatus } from "./request-place-lookups.ts";
import type { MapPin, PinKind, PinSource } from "./trip-pin-sources.ts";

const CATEGORY_OF_KIND = {
  lodging: "hotel",
  dining: "food",
} satisfies Partial<Record<PinKind, PlaceCategory>>;

/** The pins of the sources that Google found. */
export function locatePins(
  sources: PinSource[],
  statusOf: (query: string) => PlaceStatus,
): MapPin[] {
  return sources.flatMap((source) => {
    const status = statusOf(source.query);
    if (status.kind !== "found") return [];
    const { lat, lng, category } = status.place;
    return {
      ...source,
      location: { lat, lng },
      category:
        source.kind === "place" ? category : CATEGORY_OF_KIND[source.kind],
    };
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

/** The names of the sources that have no pin, because Google does not know them or did not answer. */
export function missingNames(
  sources: PinSource[],
  statusOf: (query: string) => PlaceStatus,
): string[] {
  const missing = sources.filter(({ query }) => {
    const { kind } = statusOf(query);
    return kind === "missing" || kind === "failed";
  });
  return [...new Set(missing.map((source) => source.name))];
}
