import {
  applyOps,
  withExpect,
  type DraftOp,
} from "#src/trips/ops/apply-ops.ts";
import { findItem, findEvent } from "#src/trips/ops/find-item.ts";
import { issueText } from "#src/trips/ops/op-denied.ts";
import {
  draftOpSchema,
  isPlacedItem,
  type Op,
} from "#src/trips/ops/op-schema.ts";
import type { Day, Trip } from "#src/trips/types.ts";
import type { RawBatch } from "./bind-placeholders.ts";

/** A change that applies whole, as the user accepts it. */
export interface ValidatedBatch {
  /** The days that the batch adds, changes or removes, in the order of the trip. */
  dayIds: string[];
  summary: string;
  ops: DraftOp[];
  /**
   * `ops` with an `expect` added to each, computed on the trip as the earlier
   * batches leave it. With these, the batch applies only while each thing that
   * it changes is still as the model read it.
   */
  sent: Op[];
}

export type BatchValidation =
  | {
      ok: true;
      batches: ValidatedBatch[];
      /** The trip after all the batches. */
      trip: Trip;
    }
  | { ok: false; reason: string };

/**
 * Applies the batches in order, each one whole, on the trip as the earlier
 * batches leave it, as the save queue does. It fails at the first op that
 * does not apply, and gives the reason.
 */
export function validateBatches(
  trip: Trip,
  batches: readonly RawBatch[],
): BatchValidation {
  let state = trip;
  const validated: ValidatedBatch[] = [];
  for (const [b, batch] of batches.entries()) {
    const where = `Batch ${String(b + 1)}`;
    if (batch.ops.length === 0) {
      return { ok: false, reason: `${where} has no ops.` };
    }
    const ops: DraftOp[] = [];
    for (const [o, raw] of batch.ops.entries()) {
      const read = readOp(raw);
      if (typeof read === "string") {
        return {
          ok: false,
          reason: `${where}, op ${String(o + 1)} (${String(raw.op)}): ${read}`,
        };
      }
      ops.push(read);
    }
    const sent = withExpect(state, ops);
    const result = applyOps(state, sent);
    if (result.status === "denied") {
      return {
        ok: false,
        reason: `${where}, op ${String(result.index + 1)} (${ops[result.index].op}): ${result.reason}`,
      };
    }
    if (result.status === "conflict") {
      return {
        ok: false,
        reason: `${where}, op ${String(result.index + 1)} (${ops[result.index].op}): the thing that it changes, ${namedId(ops[result.index])}, is not in the trip at that op.`,
      };
    }
    const stray = strayBefore(state, result.trip, ops);
    if (stray) {
      return {
        ok: false,
        reason: `${where}, op ${String(stray.index + 1)} (${ops[stray.index].op}): "before" is "${stray.before}", which is not in the same ${stray.list}. Name a thing of that ${stray.list}, or leave "before" out to put it last.`,
      };
    }
    const lost = lostPlace(state, result.trip, ops);
    if (lost) {
      return {
        ok: false,
        reason: `${where}, op ${String(lost.index + 1)} (${ops[lost.index].op}): "placeIds" has "${lost.id}", which is not a place, a place to eat or a lodging of the trip. Add it first, then name its id.`,
      };
    }
    validated.push({
      dayIds: changedDays(state, result.trip, ops),
      summary: batch.summary,
      ops,
      sent,
    });
    state = result.trip;
  }
  return { ok: true, batches: validated, trip: state };
}

/**
 * The first add or move of an event or an item whose `before` is not in the
 * day or list that the thing goes into. `applyOps` puts such a thing last;
 * when the model sends one, it has mixed up two days.
 */
function strayBefore(
  before: Trip,
  after: Trip,
  ops: readonly DraftOp[],
): { index: number; before: string; list: "day" | "list" } | null {
  for (const [index, op] of ops.entries()) {
    if (op.op === "addEvent" || op.op === "moveEvent") {
      if (op.before === undefined) continue;
      const event = findEvent(
        after,
        op.op === "addEvent" ? op.event.id : op.id,
      );
      const next = findEvent(after, op.before) ?? findEvent(before, op.before);
      if (event && next?.day.id !== event.day.id) {
        return { index, before: op.before, list: "day" };
      }
    }
    if (op.op === "addItem" || op.op === "moveItem") {
      if (op.before === undefined) continue;
      const item = findItem(after, op.op === "addItem" ? op.item.id : op.id);
      const next = findItem(after, op.before) ?? findItem(before, op.before);
      if (item && JSON.stringify(next?.place) !== JSON.stringify(item.place)) {
        return { index, before: op.before, list: "list" };
      }
    }
  }
  return null;
}

/**
 * The first id that the ops put on a map of places and that names no place
 * of the trip. `applyOps` accepts such an id, because a place can be removed
 * while its map stays; from the model it is a mistake.
 */
function lostPlace(
  before: Trip,
  after: Trip,
  ops: readonly DraftOp[],
): { index: number; id: string } | null {
  for (const [index, op] of ops.entries()) {
    if (op.op !== "addItem" && op.op !== "setItem") continue;
    if (op.op === "setItem" && !("placeIds" in op.fields)) continue;
    const mapId = op.op === "addItem" ? op.item.id : op.id;
    const map = findItem(after, mapId)?.item;
    if (map?.type !== "placesMap") continue;
    const was = findItem(before, mapId)?.item;
    const known = new Set(was?.type === "placesMap" ? was.placeIds : []);
    for (const id of map.placeIds) {
      if (known.has(id)) continue;
      const item = findItem(after, id)?.item;
      if (!item || !isPlacedItem(item)) return { index, id };
    }
  }
  return null;
}

/** The op, validated as `applyOps` does but without `expect`, or the reason that it is not valid. */
function readOp(raw: Record<string, unknown>): DraftOp | string {
  const draft = { ...raw };
  // The model can send an `expect`. The server adds the correct one.
  Reflect.deleteProperty(draft, "expect");
  const parsed = draftOpSchema.safeParse(draft);
  return parsed.success ? parsed.data : issueText(parsed.error);
}

function namedId(op: DraftOp): string {
  const ids = [
    "id" in op ? op.id : undefined,
    "travelerId" in op ? op.travelerId : undefined,
    "dayId" in op ? op.dayId : undefined,
  ].filter((id) => id !== undefined);
  return ids.length === 0
    ? "the trip"
    : ids.map((id) => `"${id}"`).join(" on ");
}

/**
 * The days that are new, removed, or have other plans or travelers. A
 * `moveDay` changes the date of each day that it passes, so those days count
 * as changed. The other ops that change dates (`addDay`, `removeDay`,
 * `setFirstDate`) move every later day, and those days are not listed for
 * that.
 */
function changedDays(
  before: Trip,
  after: Trip,
  ops: readonly DraftOp[],
): string[] {
  const movesDays = ops.some((op) => op.op === "moveDay");
  const old = new Map(before.days.map((day) => [day.id, day]));
  const changed = new Set<string>();
  for (const day of after.days) {
    const was = old.get(day.id);
    if (
      !was ||
      plansOf(was) !== plansOf(day) ||
      (movesDays && was.date !== day.date)
    ) {
      changed.add(day.id);
    }
  }
  for (const traveler of after.travelers) {
    const was = before.travelers.find((each) => each.id === traveler.id);
    for (const day of after.days) {
      if (was?.days[day.id] !== traveler.days[day.id]) changed.add(day.id);
    }
  }
  const kept = new Set(after.days.map((day) => day.id));
  return [
    ...after.days.filter((day) => changed.has(day.id)).map((day) => day.id),
    ...before.days.filter((day) => !kept.has(day.id)).map((day) => day.id),
  ];
}

function plansOf(day: Day): string {
  return JSON.stringify({ ...day, date: null });
}
