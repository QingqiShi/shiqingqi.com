import { describe, expect, it } from "vitest";
import sample from "../sample-trip.json";
import { tripSchema } from "../trip-schema.ts";
import type { Trip } from "../types.ts";
import { applyOps, withExpect, type DraftOp } from "./apply-ops.ts";
import { findItem } from "./find-item.ts";
import { invertOps } from "./invert-ops.ts";

const lisbon = tripSchema.parse(sample);

function applied(trip: Trip, drafts: readonly DraftOp[]): Trip {
  const result = applyOps(trip, withExpect(trip, drafts));
  if (result.status !== "applied") {
    throw new Error(`Not applied: ${JSON.stringify(result)}`);
  }
  return result.trip;
}

/** Applies the batch, then its undo, and gives the trip that the undo makes. */
function roundTrip(before: Trip, drafts: readonly DraftOp[]): Trip {
  const after = applied(before, drafts);
  expect(after).not.toEqual(before);
  return applied(after, invertOps(before, drafts));
}

const cases: [string, DraftOp[]][] = [
  [
    "trip details",
    [{ op: "setTrip", fields: { title: "Porto first", subtitle: null } }],
  ],
  ["the first date", [{ op: "setFirstDate", date: "2027-05-01" }]],
  ["an added day", [{ op: "addDay", id: "daynew", before: "day2sample" }]],
  [
    "a removed day with what it held, who was there and the stay that repeated it",
    [{ op: "removeDay", id: "day0sample" }],
  ],
  [
    "a day moved after the night that a stay repeats",
    [{ op: "moveDay", id: "day0sample" }],
  ],
  [
    "a day moved back",
    [{ op: "moveDay", id: "day3sample", before: "day1sample" }],
  ],
  [
    "a day's details",
    [
      {
        op: "setDay",
        id: "day1sample",
        fields: { title: "Sintra", routeSummary: null },
      },
    ],
  ],
  [
    "a stay's details",
    [
      {
        op: "setNight",
        dayId: "day3sample",
        fields: { note: "Late check-in", sameLodgingAs: null },
      },
    ],
  ],
  [
    "who is there on a day",
    [
      {
        op: "setPresence",
        travelerId: "rita",
        dayId: "day1sample",
        presence: null,
      },
      {
        op: "setPresence",
        travelerId: "ben",
        dayId: "day1sample",
        presence: "home",
      },
    ],
  ],
  [
    "an added event",
    [
      {
        op: "addEvent",
        dayId: "day1sample",
        event: { id: "m1lunch", time: "13:00", text: "Lunch" },
        before: "m1backup",
      },
    ],
  ],
  [
    "an event's time and text",
    [
      {
        op: "setEvent",
        id: "m0afternoon",
        fields: { time: "evening", text: null },
      },
    ],
  ],
  [
    "an event that the batch left empty",
    [{ op: "setEvent", id: "m0checkin", fields: { highlight: null } }],
  ],
  [
    "an event moved to another day",
    [{ op: "moveEvent", id: "m0dinner", dayId: "day4sample" }],
  ],
  [
    "a removed event with its items",
    [{ op: "removeEvent", id: "m0afternoon" }],
  ],
  [
    "an added item",
    [
      {
        op: "addItem",
        to: { dayId: "day1sample", list: "restaurants" },
        item: { id: "r1tascantiga", type: "restaurant", name: "Tascantiga" },
      },
    ],
  ],
  [
    "a new name that the map query followed",
    [{ op: "setItem", id: "i0view", fields: { name: "Santa Luzia" } }],
  ],
  [
    "an item moved out of an event",
    [
      {
        op: "moveItem",
        id: "i0castle",
        to: { dayId: "day0sample", list: "places" },
        before: "p0lx",
      },
    ],
  ],
  ["a removed lodging", [{ op: "removeItem", id: "l2douro" }]],
];

describe("a map of places", () => {
  const mapped = applied(lisbon, [
    {
      op: "addItem",
      to: { eventId: "m0afternoon" },
      item: {
        id: "i0map",
        type: "placesMap",
        label: "Alfama",
        placeIds: ["i0castle", "l0baixa"],
      },
    },
  ]);

  it("comes back with the event that held it and its places", () => {
    const drafts: DraftOp[] = [{ op: "removeEvent", id: "m0afternoon" }];
    expect(roundTrip(mapped, drafts)).toEqual(mapped);
  });

  it("marks the copy of a lodging whose first night is gone, and the lodging again after the undo", () => {
    const moved = applied(mapped, [
      { op: "moveEvent", id: "m0afternoon", dayId: "day1sample" },
    ]);
    const drafts: DraftOp[] = [{ op: "removeDay", id: "day0sample" }];
    const after = applied(moved, drafts);
    const copy = after.days.find((day) => day.id === "day1sample")?.night
      .lodging[0].id;
    expect(findItem(after, "i0map")?.item).toMatchObject({
      placeIds: ["i0castle", copy],
    });
    expect(roundTrip(moved, drafts)).toEqual(moved);
  });
});

describe("an undo gives back the trip as it was", () => {
  it.each(cases)("for %s", (_, drafts) => {
    expect(roundTrip(lisbon, drafts)).toEqual(lisbon);
  });

  it("for a meal moved to a new time, out of an event that then went", () => {
    const drafts: DraftOp[] = [
      { op: "setEvent", id: "m0metro", fields: { text: null } },
      {
        op: "addEvent",
        dayId: "day0sample",
        event: { id: "m0ride", time: "12:00" },
      },
      { op: "moveItem", id: "i0metro", to: { eventId: "m0ride" } },
    ];
    const after = applied(lisbon, drafts);
    expect(after.days[0].events.map((m) => m.id)).not.toContain("m0metro");
    expect(applied(after, invertOps(lisbon, drafts))).toEqual(lisbon);
  });

  it("for a batch that changes days and what they hold together", () => {
    expect(
      roundTrip(lisbon, [
        { op: "setItem", id: "i0castle", fields: { note: "Go early" } },
        { op: "addDay", id: "daynew" },
        { op: "moveEvent", id: "m1backup", dayId: "daynew" },
        { op: "removeDay", id: "day2sample" },
        { op: "moveDay", id: "day4sample", before: "day0sample" },
        { op: "setFirstDate", date: "2027-06-01" },
        { op: "removeEvent", id: "m0dinner" },
        { op: "removeItem", id: "t0cash" },
      ]),
    ).toEqual(lisbon);
  });

  it("for a batch that fills a new day, then takes it out", () => {
    expect(
      roundTrip(lisbon, [
        { op: "addDay", id: "daynew", before: "day1sample" },
        {
          op: "moveItem",
          id: "r0pasteis",
          to: { dayId: "daynew", list: "restaurants" },
        },
        { op: "removeDay", id: "daynew" },
      ]),
    ).toEqual(lisbon);
  });

  it("for a stay that repeats a night again after it had its own copy of that night", () => {
    expect(
      roundTrip(lisbon, [
        { op: "moveDay", id: "day0sample" },
        { op: "moveDay", id: "day0sample", before: "day1sample" },
        {
          op: "setNight",
          dayId: "day1sample",
          fields: {
            sameLodgingAs: { dayId: "day0sample", label: "Same again" },
          },
        },
      ]),
    ).toEqual(lisbon);
  });

  it("for a removed day after a gap in the dates", () => {
    const gap = applied(lisbon, [
      { op: "addDay", id: "daylater", date: "2027-04-30" },
    ]);
    expect(roundTrip(gap, [{ op: "removeDay", id: "daylater" }])).toEqual(gap);
  });

  it("for an event that was empty before the batch", () => {
    const empty = applied(lisbon, [
      {
        op: "addEvent",
        dayId: "day4sample",
        event: { id: "m4free", time: "afternoon" },
      },
    ]);
    expect(empty.days[4].events.map((m) => m.id)).toContain("m4free");
    expect(
      roundTrip(empty, [
        {
          op: "addItem",
          to: { eventId: "m4free" },
          item: { id: "i4tip", type: "tip", kind: "info", text: "Pack" },
        },
      ]),
    ).toEqual(empty);
  });

  it("is empty for a batch that does not apply", () => {
    expect(invertOps(lisbon, [{ op: "removeItem", id: "nothing" }])).toEqual(
      [],
    );
  });
});
