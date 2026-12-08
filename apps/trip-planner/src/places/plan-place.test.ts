import { describe, expect, it } from "vitest";
import { planPlace, type PlaceRow } from "./plan-place.ts";

const NOW = new Date("2027-04-30T12:00:00Z");
const daysAgo = (days: number) =>
  new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000);

function located(days: number): PlaceRow {
  return {
    query: "Belém Tower",
    placeId: "abc",
    lat: 38.69,
    lng: -9.21,
    locatedAt: daysAgo(days),
    searchedAt: daysAgo(days),
  };
}

function notFound(days: number): PlaceRow {
  return {
    query: "Nowhere",
    placeId: null,
    lat: null,
    lng: null,
    locatedAt: null,
    searchedAt: daysAgo(days),
  };
}

describe("planPlace", () => {
  it("searches a query that has no row", () => {
    expect(planPlace(undefined, NOW)).toEqual({ kind: "search" });
  });

  it("uses coordinates younger than 29 days, and refreshes older ones by place id", () => {
    expect(planPlace(located(28.9), NOW)).toEqual({
      kind: "located",
      location: { lat: 38.69, lng: -9.21 },
    });
    expect(planPlace(located(29), NOW)).toEqual({
      kind: "refresh",
      placeId: "abc",
    });
  });

  it("refreshes a place whose coordinates the daily expiry cleared", () => {
    const cleared = { ...located(30), lat: null, lng: null, locatedAt: null };
    expect(planPlace(cleared, NOW)).toEqual({
      kind: "refresh",
      placeId: "abc",
    });
  });

  it("keeps a place that Google did not know for a day, then searches it again", () => {
    expect(planPlace(notFound(0.9), NOW)).toEqual({ kind: "missing" });
    expect(planPlace(notFound(1), NOW)).toEqual({ kind: "search" });
  });
});
