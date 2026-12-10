import { expect, it } from "vitest";
import { opSchema } from "../ops/op-schema.ts";
import { storedTripSchema } from "../trip-schema.ts";
import { upgradeOp } from "./upgrade-op.ts";

const olderDocument = {
  schemaVersion: 1,
  id: "oldtrip01",
  title: "Rome",
  language: "en",
  timeZone: "Europe/Rome",
  people: [
    {
      id: "ana",
      name: "Ana",
      initial: "A",
      via: "air",
      days: { d1: "arrive" },
    },
  ],
  days: [
    {
      id: "d1",
      date: "2026-05-01",
      route: "Airport → Centro",
      moments: [
        {
          id: "m1",
          time: "evening",
          items: [
            { id: "r1", type: "dining", name: "Roscioli", query: "Roscioli" },
            {
              id: "s1",
              type: "signSheet",
              title: "Signs",
              signs: [{ glyph: "ztl", name: "ZTL", meaning: "No cars" }],
            },
          ],
        },
      ],
      tips: [],
      dining: [{ id: "r2", name: "Da Enzo", query: "Da Enzo" }],
      places: [{ id: "p1", name: "Forum", query: "Forum", tier: "fallback" }],
      stay: {
        lodging: [{ id: "l1", name: "Hotel" }],
        sameAs: undefined,
      },
    },
  ],
};

it("reads a trip that was saved at schema version 1 as a trip of version 2", () => {
  const trip = storedTripSchema.parse(olderDocument);
  expect(trip.schemaVersion).toBe(2);
  expect(trip.travelers[0].name).toBe("Ana");
  expect(trip.days[0].routeSummary).toBe("Airport → Centro");
  expect(trip.days[0].events[0].items.map((item) => item.type)).toEqual([
    "restaurant",
    "roadSignGuide",
  ]);
  expect(trip.days[0].restaurants).toHaveLength(1);
  expect(trip.days[0].places[0].tier).toBe("optional");
  expect(trip.days[0].night.lodging).toHaveLength(1);
});

it("reads the ops that were stored under the old names as ops of the new names", () => {
  const stored = [
    {
      op: "addMoment",
      dayId: "d1",
      moment: { id: "m2", time: "morning" },
    },
    {
      op: "addItem",
      to: { dayId: "d1", list: "dining" },
      item: { id: "r3", type: "dining", name: "Pizza", query: "Pizza" },
    },
    { op: "setStay", dayId: "d1", fields: { sameAs: null }, expect: "x" },
    {
      op: "setPresence",
      personId: "ana",
      dayId: "d1",
      presence: null,
      expect: "x",
    },
    { op: "setDay", id: "d1", fields: { route: "A → B" }, expect: "x" },
  ];
  const parsed = stored.map((op) => opSchema.parse(upgradeOp(op)));
  expect(parsed.map((op) => op.op)).toEqual([
    "addEvent",
    "addItem",
    "setNight",
    "setPresence",
    "setDay",
  ]);
});
