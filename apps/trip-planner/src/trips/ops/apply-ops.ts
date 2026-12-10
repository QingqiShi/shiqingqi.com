import { tripSchema } from "../trip-schema.ts";
import type { Day, TripEvent, Trip } from "../types.ts";
import { webLink } from "../web-link.ts";
import { addDays, daysBetween } from "./add-days.ts";
import { digest } from "./digest.ts";
import {
  checkedItem,
  cleared,
  dayOf,
  findItem,
  findEvent,
  insertBefore,
  patch,
  placeItem,
  takeItem,
  withQuery,
} from "./find-item.ts";
import { issueText, OpDenied } from "./op-denied.ts";
import { opSchema, type DraftOp, type Op } from "./op-schema.ts";

export type ApplyResult =
  | { status: "applied"; trip: Trip }
  /**
   * The thing that the op at `index` changes is not as the sender saw it.
   * `current` is that thing now, or null when it is gone. `expect` is its
   * digest: to keep the sender's change, send the op again with this
   * `expect`.
   */
  | {
      status: "conflict";
      index: number;
      current: unknown;
      expect: string | null;
    }
  /** The op at `index` cannot apply, or makes the trip invalid. */
  | { status: "denied"; index: number; reason: string };

export type { DraftOp };

type AddOp = Extract<DraftOp, { op: "addDay" | "addEvent" | "addItem" }>;

/** An add never conflicts, so it carries no `expect`. */
function isAdd(op: DraftOp): op is AddOp {
  return op.op === "addDay" || op.op === "addEvent" || op.op === "addItem";
}

/**
 * Applies a batch of ops to a trip, in order, all or none. It does not
 * change its arguments and does no I/O, so the server, the save queue and
 * the model can all use it.
 *
 * - Each op except an add must carry `expect`: the digest of the thing it
 *   changes, in the trip as it stands when that op applies (`withExpect`
 *   adds them).
 * - Moving a day keeps the dates where they are, so the contents of the day
 *   change date. Adding or removing a day moves each later day by one date.
 * - An event that the batch empties, by removing its last item or clearing
 *   its text and highlight, is removed. An event that the batch adds stays
 *   even when it is empty, unless the batch later empties it.
 * - A night that would repeat a night that is gone or later gets its own
 *   copy of that night's lodging.
 */
export function applyOps(trip: Trip, ops: readonly Op[]): ApplyResult {
  let state = structuredClone(trip);
  const touched = new Set<string>();
  for (const [index, raw] of ops.entries()) {
    const parsed = opSchema.safeParse(raw);
    if (!parsed.success) {
      return { status: "denied", index, reason: issueText(parsed.error) };
    }
    const op = parsed.data;
    const link = badLinkOf(op);
    if (link !== null) {
      return {
        status: "denied",
        index,
        reason: `${link}: a link must be an http or https address with no user name or password.`,
      };
    }
    if (!isAdd(op)) {
      const guard = guardOf(state, op);
      const now = guard === undefined ? null : digest(guard);
      if (
        !("expect" in op) ||
        (op.expect !== now && op.expect !== expectBeforeGuards(state, op))
      ) {
        return {
          status: "conflict",
          index,
          current: thingOf(state, op) ?? null,
          expect: now,
        };
      }
    }
    try {
      applyOne(state, op, touched);
    } catch (error) {
      if (error instanceof OpDenied) {
        return { status: "denied", index, reason: error.message };
      }
      throw error;
    }
    const valid = tripSchema.safeParse(state);
    if (!valid.success) {
      return { status: "denied", index, reason: issueText(valid.error) };
    }
    state = valid.data;
  }
  for (const day of state.days) {
    day.events = day.events.filter(
      (event) => !touched.has(event.id) || !isEmptyEvent(event),
    );
  }
  return { status: "applied", trip: state };
}

/**
 * Adds `expect` to each op that needs one. Each digest is of the thing as
 * that op finds it: in the trip with the ops before it applied. For a
 * sender that applies the batch to the trip that it shows.
 */
export function withExpect(trip: Trip, ops: readonly DraftOp[]): Op[] {
  let state = trip;
  const touched = new Set<string>();
  return ops.map((draft) => {
    let op: Op;
    if (isAdd(draft)) {
      op = draft;
    } else {
      const guard = guardOf(state, draft);
      op = { ...draft, expect: guard === undefined ? "gone" : digest(guard) };
    }
    // When an op cannot apply, the ops after it get their `expect` from the
    // trip as it was before that op. `applyOps` denies that op anyway.
    state = step(state, op, touched) ?? state;
    return op;
  });
}

/**
 * The trip after the drafts, made as `applyOps` makes it, except that it
 * does not check `expect` and keeps every event, even an empty one.
 * Undefined when a draft cannot apply.
 */
export function applyDrafts(
  trip: Trip,
  drafts: readonly DraftOp[],
): Trip | undefined {
  let state: Trip | undefined = trip;
  const touched = new Set<string>();
  for (const draft of drafts) {
    const op = isAdd(draft) ? draft : { ...draft, expect: "-" };
    state = step(state, op, touched);
    if (!state) return undefined;
  }
  return state;
}

/** The trip after one op, or undefined when the op cannot apply. */
function step(trip: Trip, op: Op, touched: Set<string>): Trip | undefined {
  const parsed = opSchema.safeParse(op);
  if (!parsed.success || badLinkOf(parsed.data) !== null) return undefined;
  const state = structuredClone(trip);
  try {
    applyOne(state, parsed.data, touched);
  } catch (error) {
    if (error instanceof OpDenied) return undefined;
    throw error;
  }
  const valid = tripSchema.safeParse(state);
  return valid.success ? valid.data : undefined;
}

/**
 * The name of a link field that the op sets to text that is not a web link,
 * or null. Only the fields that the op sets are checked, so an old bad link
 * on a thing does not block other changes to it.
 */
function badLinkOf(op: DraftOp): string | null {
  switch (op.op) {
    case "addItem":
      return webLink.badField(op.item);
    case "setItem":
    case "setNight":
      return webLink.badField(op.fields);
    default:
      return null;
  }
}

/** The digest that an op carries as `expect` when it applies to `trip`. Null for an add, or when the thing is gone. */
export function expectedOf(trip: Trip, op: DraftOp): string | null {
  if (isAdd(op)) return null;
  const guard = guardOf(trip, op);
  return guard === undefined ? null : digest(guard);
}

/**
 * What `expect` digests for an op. By default it is the thing that the op
 * changes (`thingOf`). A move or a remove adds where the thing is: its day,
 * event or list. A remove would take the thing from a place where someone
 * else put it, and a move would write over that place. The position among
 * neighbouring things is left out, because it changes each time a neighbour
 * moves. A remove of a day adds who is there that day, because that goes
 * with the day. A change to the night of a day adds the ids of the lodging
 * of that day and of the day it repeats, because a repeat hides the
 * lodging of its own day and ends the nights of the day it repeats.
 */
function guardOf(trip: Trip, op: DraftOp): unknown {
  switch (op.op) {
    case "removeDay": {
      const day = trip.days.find((each) => each.id === op.id);
      if (!day) return undefined;
      return {
        day,
        presence: trip.travelers.map((traveler) => [
          traveler.id,
          traveler.days[op.id] ?? null,
        ]),
      };
    }
    case "moveEvent":
    case "removeEvent": {
      const found = findEvent(trip, op.id);
      return found && { event: found.event, dayId: found.day.id };
    }
    case "moveItem":
    case "removeItem": {
      const found = findItem(trip, op.id);
      return found && { item: found.item, place: found.place };
    }
    case "setNight": {
      const day = trip.days.find((each) => each.id === op.dayId);
      if (!day) return undefined;
      const lodgingIds = (each: Day | undefined) =>
        each?.night.lodging.map((lodging) => lodging.id) ?? null;
      const repeated = trip.days.find(
        (each) => each.id === day.night.sameLodgingAs?.dayId,
      );
      return {
        night: thingOf(trip, op),
        lodging: lodgingIds(day),
        repeated: lodgingIds(repeated),
      };
    }
    default:
      return thingOf(trip, op);
  }
}

/**
 * The digest of the thing only, which an editor that was open before
 * `guardOf` covered more than the thing still sends as `expect`.
 * `applyOps` accepts it too, so that such an editor saves as before, with
 * no more protection than it had. Remove this function when no such editor
 * is open any more.
 */
function expectBeforeGuards(trip: Trip, op: DraftOp): string | null {
  // An old `setNight` cannot see a lodging that was added to its day or to
  // the day it repeats, and could hide it. So it always gets a conflict.
  if (op.op === "setNight") return null;
  const thing = thingOf(trip, op);
  return thing === undefined ? null : digest(thing);
}

/**
 * The thing that an op changes. For a set op, only the fields that it sets.
 * For a move or a remove, the whole thing with what it holds. For
 * `moveDay`, the order of the days.
 */
function thingOf(trip: Trip, op: DraftOp): unknown {
  switch (op.op) {
    case "setTrip":
      return {
        title: trip.title,
        subtitle: trip.subtitle,
        party: trip.party,
        timeZone: trip.timeZone,
        language: trip.language,
      };
    case "setFirstDate":
      return { firstDate: trip.days[0].date };
    case "removeDay":
      return trip.days.find((day) => day.id === op.id);
    case "moveDay":
      return { dayIds: trip.days.map((day) => day.id) };
    case "setDay": {
      const day = trip.days.find((each) => each.id === op.id);
      if (!day) return undefined;
      const {
        id: _id,
        date: _date,
        events: _events,
        tips: _tips,
        restaurants: _restaurants,
        places: _places,
        night: _night,
        ...own
      } = day;
      return own;
    }
    case "setEvent": {
      const event = findEvent(trip, op.id)?.event;
      if (!event) return undefined;
      return {
        time: event.time,
        text: event.text,
        highlight: event.highlight,
      };
    }
    case "moveEvent":
    case "removeEvent":
      return findEvent(trip, op.id)?.event;
    case "setItem":
    case "moveItem":
    case "removeItem":
      return findItem(trip, op.id)?.item;
    case "setNight": {
      const day = trip.days.find((each) => each.id === op.dayId);
      if (!day) return undefined;
      const { lodging: _lodging, ...own } = day.night;
      return own;
    }
    case "setPresence": {
      const traveler = trip.travelers.find((each) => each.id === op.travelerId);
      if (!traveler || !trip.days.some((day) => day.id === op.dayId)) {
        return undefined;
      }
      return { presence: traveler.days[op.dayId] ?? null };
    }
    case "addDay":
    case "addEvent":
    case "addItem":
      return undefined;
  }
}

function applyOne(trip: Trip, op: DraftOp, touched: Set<string>) {
  switch (op.op) {
    case "setTrip":
      patch(trip, op.fields);
      return;
    case "setFirstDate": {
      const shift = daysBetween(trip.days[0].date, op.date);
      for (const day of trip.days) day.date = addDays(day.date, shift);
      return;
    }
    case "addDay": {
      const at = dayIndexBefore(trip, op.before);
      const date =
        op.date ??
        (at < trip.days.length
          ? trip.days[at].date
          : addDays(trip.days[trip.days.length - 1].date, 1));
      for (const day of trip.days.slice(at)) day.date = addDays(day.date, 1);
      trip.days.splice(at, 0, {
        id: op.id,
        date,
        events: [],
        tips: [],
        restaurants: [],
        places: [],
        night: { lodging: [] },
      });
      return;
    }
    case "removeDay": {
      if (trip.days.length === 1) {
        throw new OpDenied("A trip keeps at least one day.");
      }
      const before = structuredClone(trip.days);
      const at = dayIndex(trip, op.id);
      for (const day of trip.days.slice(at + 1)) {
        day.date = addDays(day.date, -1);
      }
      trip.days.splice(at, 1);
      for (const traveler of trip.travelers) {
        traveler.days = Object.fromEntries(
          Object.entries(traveler.days).filter(([dayId]) => dayId !== op.id),
        );
      }
      keepStaysEarlier(trip, before);
      return;
    }
    case "moveDay": {
      if (op.before === op.id) return;
      const before = structuredClone(trip.days);
      const dates = trip.days.map((day) => day.date);
      const [plan] = trip.days.splice(dayIndex(trip, op.id), 1);
      const at = dayIndexBefore(trip, op.before);
      trip.days.splice(at, 0, plan);
      trip.days.forEach((day, i) => {
        day.date = dates[i];
      });
      keepStaysEarlier(trip, before);
      return;
    }
    case "setDay":
      patch(dayOf(trip, op.id), op.fields);
      return;
    case "addEvent": {
      const event: TripEvent = {
        id: op.event.id,
        time: op.event.time,
        items: [],
      };
      patch(event, { text: op.event.text, highlight: op.event.highlight });
      insertBefore(dayOf(trip, op.dayId).events, event, op.before);
      touched.delete(event.id);
      return;
    }
    case "setEvent": {
      const found = findEvent(trip, op.id);
      if (!found) throw new OpDenied(`No event ${op.id}.`);
      const { text, highlight } = found.event;
      patch(found.event, op.fields);
      if (
        (text && !found.event.text) ||
        (highlight && !found.event.highlight)
      ) {
        touched.add(op.id);
      }
      return;
    }
    case "moveEvent": {
      const target = dayOf(trip, op.dayId);
      const found = findEvent(trip, op.id);
      if (!found) throw new OpDenied(`No event ${op.id}.`);
      found.day.events.splice(found.index, 1);
      insertBefore(target.events, found.event, op.before);
      return;
    }
    case "removeEvent": {
      const found = findEvent(trip, op.id);
      if (!found) throw new OpDenied(`No event ${op.id}.`);
      found.day.events.splice(found.index, 1);
      return;
    }
    case "addItem":
      placeItem(
        trip,
        checkedItem(withQuery(cleared(op.item))),
        op.to,
        op.before,
      );
      return;
    case "setItem": {
      const found = findItem(trip, op.id);
      if (!found) throw new OpDenied(`No item ${op.id}.`);
      if ("id" in op.fields || "type" in op.fields) {
        throw new OpDenied("The id and the kind of an item never change.");
      }
      const next: Record<string, unknown> = { ...found.item };
      const queryFollows =
        "query" in next && next.query === next.name && !("query" in op.fields);
      patch(next, op.fields);
      if (queryFollows) next.query = next.name;
      const item = checkedItem(withQuery(next));
      takeItem(trip, found);
      placeItem(trip, item, found.place, found.nextId);
      return;
    }
    case "moveItem": {
      const found = findItem(trip, op.id);
      if (!found) throw new OpDenied(`No item ${op.id}.`);
      takeItem(trip, found);
      if ("eventId" in found.place) touched.add(found.place.eventId);
      placeItem(trip, found.item, op.to, op.before);
      return;
    }
    case "removeItem": {
      const found = findItem(trip, op.id);
      if (!found) throw new OpDenied(`No item ${op.id}.`);
      takeItem(trip, found);
      if ("eventId" in found.place) touched.add(found.place.eventId);
      return;
    }
    case "setNight":
      patch(dayOf(trip, op.dayId).night, op.fields);
      return;
    case "setPresence": {
      const traveler = trip.travelers.find((each) => each.id === op.travelerId);
      if (!traveler) throw new OpDenied(`No traveler ${op.travelerId}.`);
      dayOf(trip, op.dayId);
      if (op.presence) {
        traveler.days[op.dayId] = op.presence;
      } else {
        Reflect.deleteProperty(traveler.days, op.dayId);
      }
      return;
    }
  }
}

/** The index where a day goes: in front of the day `before`, or last. */
function dayIndexBefore(trip: Trip, before: string | undefined) {
  const at = before ? dayIndex(trip, before) : -1;
  // As in `insertBefore`: when `before` is gone, the day goes last.
  return at < 0 ? trip.days.length : at;
}

function dayIndex(trip: Trip, id: string) {
  return trip.days.findIndex((day) => day.id === id);
}

function isEmptyEvent(event: TripEvent) {
  return (
    event.text === undefined &&
    event.highlight === undefined &&
    event.items.length === 0
  );
}

/**
 * When the lodging `id` is gone, replaces its id with `copyId` on each map
 * that marks it.
 */
function moveOnMaps(trip: Trip, id: string, copyId: string) {
  if (findItem(trip, id)) return;
  for (const event of trip.days.flatMap((day) => day.events)) {
    for (const item of event.items) {
      if (item.type !== "placesMap") continue;
      item.placeIds = item.placeIds.map((each) =>
        each === id ? copyId : each,
      );
    }
  }
}

/**
 * A night can repeat only an earlier night. When a night would repeat a
 * night that is gone or now later, it repeats what that night repeated if
 * that is still earlier. Otherwise it gets its own copy of the lodging. The
 * id of a copy comes from the id of the lodging and the day, so every
 * caller makes the same ids, and a night that already holds a copy gets no
 * second one.
 */
function keepStaysEarlier(trip: Trip, before: Day[]) {
  trip.days.forEach((day, i) => {
    const sameLodgingAs = day.night.sameLodgingAs;
    if (!sameLodgingAs) return;
    const isEarlier = (id: string) => {
      const at = dayIndex(trip, id);
      return at >= 0 && at < i;
    };
    if (isEarlier(sameLodgingAs.dayId)) return;
    const seen = new Set<string>();
    let source = before.find((each) => each.id === sameLodgingAs.dayId);
    while (source?.night.sameLodgingAs && !seen.has(source.id)) {
      seen.add(source.id);
      const next = source.night.sameLodgingAs.dayId;
      if (isEarlier(next)) {
        day.night.sameLodgingAs = { ...sameLodgingAs, dayId: next };
        return;
      }
      source = before.find((each) => each.id === next);
    }
    const held = new Set(day.night.lodging.map((lodging) => lodging.id));
    const copies = (source?.night.lodging ?? [])
      .map((lodging) => ({
        ...structuredClone(lodging),
        id: `l${digest(`${lodging.id}@${day.id}`)}`,
      }))
      .filter((copy) => !held.has(copy.id));
    day.night.lodging = [...copies, ...day.night.lodging];
    delete day.night.sameLodgingAs;
    for (const lodging of source?.night.lodging ?? []) {
      moveOnMaps(trip, lodging.id, `l${digest(`${lodging.id}@${day.id}`)}`);
    }
  });
}
