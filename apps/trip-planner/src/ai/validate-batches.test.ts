import { describe, expect, it } from "vitest";
import { applyOps } from "#src/trips/ops/apply-ops.ts";
import { findEvent } from "#src/trips/ops/find-item.ts";
import sample from "#src/trips/sample-trip.json";
import { entityId, tripSchema } from "#src/trips/trip-schema.ts";
import type { Trip } from "#src/trips/types.ts";
import { bindPlaceholders, type RawBatch } from "./bind-placeholders.ts";
import { validateBatches, type BatchValidation } from "./validate-batches.ts";

const trip = tripSchema.parse(sample);

function validate(
  batches: { ops: Record<string, unknown>[] }[],
): BatchValidation {
  const raw: RawBatch[] = batches.map((batch) => ({
    summary: "A change",
    ...batch,
  }));
  const bound = bindPlaceholders(raw);
  return bound.ok ? validateBatches(trip, bound.batches) : bound;
}

function reasonOf(batches: { ops: Record<string, unknown>[] }[]) {
  const validation = validate(batches);
  return validation.ok ? null : validation.reason;
}

function applyAll(from: Trip, validation: BatchValidation) {
  if (!validation.ok) throw new Error(validation.reason);
  let state = from;
  for (const { sent } of validation.batches) {
    const result = applyOps(state, sent);
    if (result.status !== "applied") throw new Error(result.status);
    state = result.trip;
  }
  return state;
}

describe("placeholders", () => {
  it("gives one new id to one placeholder through all the batches", () => {
    const validation = validate([
      {
        ops: [
          {
            op: "addEvent",
            dayId: "day3sample",
            before: "m3foz",
            event: { id: "$lunch", time: "13:00", text: "Lunch" },
          },
        ],
      },
      {
        ops: [
          {
            op: "addItem",
            to: { eventId: "$lunch" },
            item: { id: "$cafe", type: "restaurant", name: "Café Majestic" },
          },
        ],
      },
    ]);
    if (!validation.ok) throw new Error(validation.reason);
    const [first, second] = validation.batches;
    const [add] = first.ops;
    if (add.op !== "addEvent") throw new Error(add.op);
    const eventId = add.event.id;
    expect(entityId.safeParse(eventId).success).toBe(true);
    expect(second.ops[0]).toMatchObject({ to: { eventId } });
    const after = applyAll(trip, validation);
    const day = after.days.find((each) => each.id === "day3sample");
    expect(day?.events.map((event) => event.text)).toContain("Lunch");
  });

  it("denies a placeholder that names nothing yet, one that names two things, and a new thing with an id of its own", () => {
    const add = (id: string) => ({
      op: "addEvent",
      dayId: "day3sample",
      event: { id, time: "13:00", text: "Lunch" },
    });
    const usedFirst = reasonOf([
      {
        ops: [
          {
            op: "addItem",
            to: { eventId: "$lunch" },
            item: { id: "$x", type: "tip", kind: "info", text: "Hi" },
          },
          add("$lunch"),
        ],
      },
    ]);
    expect(usedFirst).toContain("names nothing");
    expect(reasonOf([{ ops: [add("$a"), add("$a")] }])).toContain(
      "two new things",
    );
    expect(reasonOf([{ ops: [add("lunch")] }])).toContain("placeholder");
  });
});

describe("a map of places", () => {
  const mapOf = (placeIds: string[]) => ({
    op: "addItem",
    to: { eventId: "m2evening" },
    item: { id: "$map", type: "placesMap", label: "Old town", placeIds },
  });

  it("marks places that are in the trip and places that the batch adds", () => {
    const validation = validate([
      {
        ops: [
          {
            op: "addItem",
            to: { eventId: "m2evening" },
            item: { id: "$tower", type: "place", name: "Clérigos Tower" },
          },
          mapOf(["i0castle", "$tower"]),
        ],
      },
    ]);
    if (!validation.ok) throw new Error(validation.reason);
    const items = findEvent(
      applyAll(trip, validation),
      "m2evening",
    )?.event.items.slice(-2);
    const [tower, map] = items ?? [];
    expect(map).toMatchObject({ placeIds: ["i0castle", tower.id] });
  });

  it("lets a map that marks a place that is gone take a new name", () => {
    const added = applyAll(trip, validate([{ ops: [mapOf(["i0castle"])] }]));
    const map = findEvent(added, "m2evening")?.event.items.at(-1);
    const gone = validateBatches(added, [
      { summary: "", ops: [{ op: "removeItem", id: "i0castle" }] },
      {
        summary: "",
        ops: [{ op: "setItem", id: map?.id, fields: { label: "Alfama" } }],
      },
    ]);
    expect(gone.ok).toBe(true);
  });

  it("denies an id that names no place, so that the model corrects it", () => {
    expect(reasonOf([{ ops: [mapOf(["nosuchplace"])] }])).toContain(
      "nosuchplace",
    );
    expect(reasonOf([{ ops: [mapOf(["$later"])] }])).toContain("names nothing");
  });
});

describe("the validation of the batches", () => {
  it("names the batch and the op that does not apply", () => {
    expect(
      reasonOf([
        {
          ops: [{ op: "setEvent", id: "m2evening", fields: { time: "20:00" } }],
        },
        { ops: [{ op: "removeEvent", id: "nosuchevent" }] },
      ]),
    ).toMatch(/^Batch 2, op 1 \(removeEvent\)/);
    expect(reasonOf([{ ops: [] }])).toBe("Batch 1 has no ops.");
    // `applyOps` puts an event last when its `before` is on another day.
    expect(
      reasonOf([
        {
          ops: [
            {
              op: "addEvent",
              dayId: "day2sample",
              before: "m3foz",
              event: { id: "$lunch", time: "13:00", text: "Lunch" },
            },
          ],
        },
      ]),
    ).toContain("not in the same day");
  });

  it("names both days of a move between days, and of a swap of two days", () => {
    const validation = validate([
      {
        ops: [
          {
            op: "moveItem",
            id: "i0castle",
            to: { dayId: "day3sample", list: "places" },
          },
        ],
      },
      { ops: [{ op: "moveDay", id: "day3sample", before: "day2sample" }] },
    ]);
    if (!validation.ok) throw new Error(validation.reason);
    expect(validation.batches.map((batch) => batch.dayIds)).toEqual([
      ["day0sample", "day3sample"],
      ["day3sample", "day2sample"],
    ]);
  });
});
