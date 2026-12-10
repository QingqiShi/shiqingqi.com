import { describe, expect, it } from "vitest";
import type { PlaceStatus } from "#src/places/trip-locations-provider.tsx";
import type { Trip } from "#src/trips/types.ts";
import { tripCities } from "./trip-cities.ts";

const found = (lat: number, lng: number): PlaceStatus => ({
  kind: "found",
  location: { lat, lng },
});
const answers: Record<string, PlaceStatus> = {
  "São Jorge Castle": found(38.7139, -9.1335),
  "Carmo Convent": found(38.712, -9.1406),
  "LX Factory": found(38.7036, -9.1789),
  "Cabo da Roca": found(38.7804, -9.4989),
  "Clérigos Tower": found(41.1458, -8.6146),
  "Lisbon hotel": found(38.7106, -9.1366),
  "Airport hotel": found(51.47, -0.45),
};
const statusOf = (query: string) =>
  answers[query] ?? { kind: "missing" as const };

function tripOf(
  ...days: { title: string; places: string[]; lodging?: string }[]
): Trip {
  return {
    schemaVersion: 2,
    id: "trip",
    title: "Trip",
    language: "zh",
    timeZone: "Europe/Lisbon",
    travelers: [],
    days: days.map(({ title, places, lodging }, index) => ({
      id: `day-${String(index)}`,
      date: `2027-04-1${String(index)}`,
      title,
      events: [],
      tips: [],
      restaurants: [],
      places: places.map((name) => ({ id: name, name, query: name })),
      night: { lodging: lodging ? [{ id: lodging, name: lodging }] : [] },
    })),
  };
}

describe("tripCities", () => {
  it("puts each place and lodging in its city, once, in the order of the trip", () => {
    const cities = tripCities(
      tripOf(
        { title: "出发", places: [], lodging: "Airport hotel" },
        { title: "波尔图", places: ["Clérigos Tower"] },
        { title: "里斯本", places: ["Carmo Convent"], lodging: "Lisbon hotel" },
        { title: "里斯本", places: ["Carmo Convent", "LX Factory"] },
      ),
      statusOf,
    );
    expect(cities.map((city) => city.pins.map((pin) => pin.query))).toEqual([
      ["Clérigos Tower"],
      ["Carmo Convent", "LX Factory", "Lisbon hotel"],
    ]);
    expect(cities[1].dayIndexes).toEqual([2, 3]);
  });

  it("takes the name that most days of the city share", () => {
    const [city] = tripCities(
      tripOf(
        { title: "波尔图 → 里斯本", places: ["Carmo Convent"] },
        { title: "里斯本", places: ["São Jorge Castle"] },
      ),
      statusOf,
    );
    expect(city.name).toBe("里斯本");
  });

  it("has no name of its own when the days do not agree on one", () => {
    const [city] = tripCities(
      tripOf(
        { title: "古迹", places: ["Carmo Convent"] },
        { title: "市场", places: ["LX Factory"] },
      ),
      statusOf,
    );
    expect(city.name).toBeNull();
  });

  it("starts the map on the core of the city, without a far trip out of it", () => {
    const [city] = tripCities(
      tripOf({
        title: "里斯本",
        places: [
          "São Jorge Castle",
          "Carmo Convent",
          "LX Factory",
          "Cabo da Roca",
        ],
      }),
      statusOf,
    );
    expect(city.pins).toHaveLength(4);
    expect(city.core.map((pin) => pin.query)).toEqual([
      "São Jorge Castle",
      "Carmo Convent",
      "LX Factory",
    ]);
  });
});
