import { describe, expect, it } from "vitest";
import { dayMapView, type PinSource } from "./day-map-view.ts";
import type { PlaceStatus } from "./request-place-lookups.ts";

const found = (lat: number, lng: number): PlaceStatus => ({
  kind: "found",
  place: { lat, lng, category: "sight" },
});
const answers: Record<string, PlaceStatus> = {
  "Grand Palace": found(13.75, 100.4916),
  "Wat Pho": found(13.7464, 100.4928),
  Chatuchak: found(13.7998, 100.5504),
  "Bangkok hotel": found(13.7246, 100.5475),
  "Chiang Mai hotel": found(18.7972, 98.9684),
  "Penang Hill": found(5.4085, 100.2773),
  "Closed bar": { kind: "missing" },
  "Blocked cafe": { kind: "failed" },
};
const statusOf = (query: string): PlaceStatus =>
  answers[query] ?? { kind: "pending" };

const place = (query: string, dayIndex: number): PinSource => ({
  query,
  name: query,
  kind: "place",
  dayIndex,
  momentId: `m-${query}`,
});
const bed = (query: string, dayIndex: number): PinSource => ({
  query,
  name: query,
  kind: "lodging",
  dayIndex,
});

function readyPins(sources: PinSource[], dayIndex: number) {
  const view = dayMapView(sources, statusOf, dayIndex);
  if (view.kind !== "ready") throw new Error(`The view is ${view.kind}.`);
  return view.pins;
}
const queries = (pins: { query: string }[]) =>
  pins.map((pin) => pin.query).toSorted();

describe("dayMapView", () => {
  it("shows the day's own pins, however far apart", () => {
    const pins = readyPins(
      [place("Penang Hill", 0), place("Grand Palace", 0)],
      0,
    );
    expect(queries(pins)).toEqual(["Grand Palace", "Penang Hill"]);
  });

  it("adds another day's pin within 50 km and leaves out a far one", () => {
    const pins = readyPins(
      [
        place("Grand Palace", 1),
        place("Chatuchak", 2),
        place("Penang Hill", 0),
        bed("Chiang Mai hotel", 3),
      ],
      1,
    );
    expect(pins.map((pin) => [pin.query, pin.isToday]).toSorted()).toEqual([
      ["Chatuchak", false],
      ["Grand Palace", true],
    ]);
  });

  it("centres a day with no places of its own on its bed", () => {
    const sources = [
      place("Grand Palace", 0),
      place("Penang Hill", 1),
      bed("Bangkok hotel", 2),
    ];
    expect(queries(readyPins(sources, 2))).toEqual([
      "Bangkok hotel",
      "Grand Palace",
    ]);
  });

  it("centres the last day, with no bed, on the night before", () => {
    const sources = [
      place("Wat Pho", 0),
      bed("Bangkok hotel", 0),
      place("Penang Hill", 0),
    ];
    expect(queries(readyPins(sources, 1))).toEqual([
      "Bangkok hotel",
      "Wat Pho",
    ]);
  });

  it("keeps one pin per query, and the day's own copy wins", () => {
    const pins = readyPins(
      [place("Wat Pho", 0), place("Wat Pho", 1), place("Grand Palace", 1)],
      1,
    );
    expect(pins.filter((pin) => pin.query === "Wat Pho")).toEqual([
      expect.objectContaining({ dayIndex: 1, isToday: true }),
    ]);
  });

  it("keeps the room for a day whose own places are not answered yet", () => {
    const view = dayMapView([place("Unknown temple", 0)], statusOf, 0);
    expect(view).toMatchObject({ kind: "waiting", keepsRoom: true });
  });

  it("hides a day when Google finds none of its own places", () => {
    const sources = [
      place("Closed bar", 0),
      place("Blocked cafe", 0),
      place("Wat Pho", 1),
    ];
    expect(dayMapView(sources, statusOf, 0)).toEqual({ kind: "hidden" });
  });

  it("hides a day with no places of its own and only a bed near it", () => {
    const sources = [bed("Bangkok hotel", 0), place("Penang Hill", 1)];
    expect(dayMapView(sources, statusOf, 0)).toEqual({ kind: "hidden" });
  });

  it("names a missing place, and leaves a failed one off the map and the list", () => {
    const view = dayMapView(
      [place("Wat Pho", 0), place("Closed bar", 0), place("Blocked cafe", 0)],
      statusOf,
      0,
    );
    expect(view).toMatchObject({ kind: "ready", missing: ["Closed bar"] });
    expect(view.kind === "ready" && queries(view.pins)).toEqual(["Wat Pho"]);
  });
});
