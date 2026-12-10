import { expect, it } from "vitest";
import sampleTrip from "#src/trips/sample-trip.json";
import { tripSchema } from "#src/trips/trip-schema.ts";
import { weatherPoints } from "./get-trip-weather.ts";

it("fetches a forecast for a day that has a place and no written forecast", () => {
  const trip = tripSchema.parse(sampleTrip);
  const day = trip.days.find((each) => each.coords && !each.weather);
  if (!day) throw new Error("The sample trip has no such day");

  expect(weatherPoints(trip).map((point) => point.dayId)).toContain(day.id);
});
