import { describe, expect, it } from "vitest";
import { buildDayTimeline } from "./build-day-timeline";
import sample from "@/trips/sample-trip.json";
import { tripSchema } from "@/trips/trip-schema";

const trip = tripSchema.parse(sample);

describe("buildDayTimeline", () => {
  it("orders clock times and parts of the day, and leaves out events with only a highlight", () => {
    expect(buildDayTimeline(trip.days[0]).map((event) => event.id)).toEqual([
      "m0flight",
      "m0metro",
      "m0afternoon",
      "m0dinner",
    ]);
  });

  it("puts a backup plan after the day", () => {
    expect(buildDayTimeline(trip.days[1]).map((event) => event.id)).toEqual([
      "m1signs",
      "m1backup",
    ]);
  });
});
