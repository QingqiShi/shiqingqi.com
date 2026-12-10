import type { Day, TripEvent, Trip } from "../types.ts";
import {
  applyDrafts,
  applyOps,
  withExpect,
  type DraftOp,
} from "./apply-ops.ts";
import { digest } from "./digest.ts";
import { dayLists } from "./find-item.ts";
import type { Item, ItemPlace } from "./op-schema.ts";

/**
 * The batch that undoes a batch: applied to the trip that `ops` made from
 * `before`, it gives `before` again, with the same ids. It is empty when
 * `ops` do not apply to `before`.
 *
 * The undo first reverses the ops on days, from the last op to the first,
 * so each day gets its contents and its date back. Then it changes what the
 * days hold to what `before` holds. That also undoes what the batch changed
 * on its own: an event that it removed because it left it empty, and a
 * lodging that it copied into a night.
 */
export function invertOps(before: Trip, ops: readonly DraftOp[]): DraftOp[] {
  const forward = applyOps(before, withExpect(before, ops));
  if (forward.status !== "applied") return [];
  const after = forward.trip;
  const undo: DraftOp[] = [];
  const tripFields = changed(after, before, [
    "title",
    "subtitle",
    "party",
    "timeZone",
    "language",
  ]);
  if (tripFields) undo.push({ op: "setTrip", fields: tripFields });
  undo.push(...undoDays(before, ops));
  const days = applyDrafts(after, undo);
  if (!days) return undo;
  return [...undo, ...restoreContent(days, before)];
}

/** The ops that put the days back in order and on their dates, for the last op first. */
function undoDays(before: Trip, ops: readonly DraftOp[]): DraftOp[] {
  const undo: DraftOp[] = [];
  let state = before;
  for (const op of ops) {
    const at = state.days.findIndex((day) => "id" in op && day.id === op.id);
    const next = state.days.at(at + 1)?.id;
    switch (op.op) {
      case "addDay":
        undo.unshift({ op: "removeDay", id: op.id });
        break;
      case "removeDay":
        undo.unshift({
          op: "addDay",
          id: op.id,
          date: state.days[at].date,
          ...(next && { before: next }),
        });
        break;
      case "moveDay":
        undo.unshift({
          op: "moveDay",
          id: op.id,
          ...(next && { before: next }),
        });
        break;
      case "setFirstDate":
        undo.unshift({ op: "setFirstDate", date: state.days[0].date });
        break;
      default:
        break;
    }
    state = applyDrafts(state, [op]) ?? state;
  }
  return undo;
}

/**
 * The ops that change what each day holds from `from` to `to`, when the two
 * have the same days in the same order.
 */
function restoreContent(from: Trip, to: Trip): DraftOp[] {
  const ops: DraftOp[] = [];
  for (const day of to.days) {
    const now = from.days.find((each) => each.id === day.id);
    if (!now) continue;
    const dayFields = changed(now, day, [
      "title",
      "routeSummary",
      "driving",
      "drivingMinutes",
      "weather",
      "coords",
    ]);
    if (dayFields) ops.push({ op: "setDay", id: day.id, fields: dayFields });
    const nightFields = changed(now.night, day.night, [
      "summary",
      "note",
      "bookingUrl",
      "sameLodgingAs",
    ]);
    if (nightFields) {
      ops.push({ op: "setNight", dayId: day.id, fields: nightFields });
    }
  }
  for (const traveler of to.travelers) {
    const now = from.travelers.find((each) => each.id === traveler.id);
    if (!now) continue;
    for (const dayId of new Set([
      ...Object.keys(now.days),
      ...Object.keys(traveler.days),
    ])) {
      if (now.days[dayId] !== traveler.days[dayId]) {
        ops.push({
          op: "setPresence",
          travelerId: traveler.id,
          dayId,
          presence: traveler.days[dayId] ?? null,
        });
      }
    }
  }
  return [...ops, ...restoreEvents(from, to)];
}

/**
 * The ops that put each event and each item where `to` has it, with the
 * values that `to` has. An event that is empty in `to` is added last,
 * because a batch removes an event that it leaves empty.
 */
function restoreEvents(from: Trip, to: Trip): DraftOp[] {
  const fromEvents = eventsOf(from);
  const toEvents = eventsOf(to);
  const comesBack = new Set(
    [...toEvents.values()]
      .filter(
        ({ event }) =>
          isEmpty(event) && !same(fromEvents.get(event.id)?.event, event),
      )
      .map(({ event }) => event.id),
  );

  const ops: DraftOp[] = [];
  for (const day of to.days) {
    const wanted = day.events.filter((event) => !comesBack.has(event.id));
    const now = from.days.find((each) => each.id === day.id)?.events ?? [];
    ops.push(
      ...arrange(wanted, now, (event, before) => {
        if (!fromEvents.has(event.id)) {
          return {
            op: "addEvent",
            dayId: day.id,
            event: newEvent(event),
            ...before,
          };
        }
        return { op: "moveEvent", id: event.id, dayId: day.id, ...before };
      }),
    );
    for (const event of wanted) {
      const was = fromEvents.get(event.id)?.event;
      if (!was) continue;
      const fields = changed(was, event, ["text", "highlight"]);
      if (was.time !== event.time || fields) {
        ops.push({
          op: "setEvent",
          id: event.id,
          fields: { ...fields, time: event.time },
        });
      }
    }
  }

  ops.push(...restoreItems(from, to));

  for (const id of fromEvents.keys()) {
    if (!toEvents.has(id) || comesBack.has(id)) {
      ops.push({ op: "removeEvent", id });
    }
  }
  for (const day of to.days) {
    const events = day.events;
    for (let i = events.length - 1; i >= 0; i--) {
      if (!comesBack.has(events[i].id)) continue;
      const next = events.at(i + 1)?.id;
      ops.push({
        op: "addEvent",
        dayId: day.id,
        event: newEvent(events[i]),
        ...(next && { before: next }),
      });
    }
  }
  return ops;
}

/** The ops that change each item to what `to` has, move it where `to` has it, and remove the rest. */
function restoreItems(from: Trip, to: Trip): DraftOp[] {
  const fromItems = itemsOf(from);
  const toItems = itemsOf(to);
  const ops: DraftOp[] = [];
  for (const [id, { item }] of toItems) {
    const was = fromItems.get(id)?.item;
    if (!was || same(was, item)) continue;
    const fields: Record<string, unknown> = {};
    for (const key of new Set([...Object.keys(was), ...Object.keys(item)])) {
      if (key === "id" || key === "type") continue;
      const value: unknown = Reflect.get(item, key);
      if (!same(Reflect.get(was, key), value)) fields[key] = value ?? null;
    }
    // `applyOps` changes a `query` that equals `name` along with a new name,
    // unless the op sets `query`.
    if ("name" in fields) fields.query = Reflect.get(item, "query") ?? null;
    ops.push({ op: "setItem", id, fields });
  }

  const fromContainers = containersOf(from);
  for (const [key, { place, items }] of containersOf(to)) {
    ops.push(
      ...arrange(items, fromContainers.get(key)?.items ?? [], (item, before) =>
        fromItems.has(item.id)
          ? { op: "moveItem", id: item.id, to: place, ...before }
          : { op: "addItem", to: place, item, ...before },
      ),
    );
  }

  for (const id of fromItems.keys()) {
    if (!toItems.has(id)) ops.push({ op: "removeItem", id });
  }
  return ops;
}

/**
 * The ops that put `wanted` in order in a place that now holds `now`. The
 * longest subsequence that is already in the right order stays. Each other
 * entry goes just before the entry that follows it in `wanted`, working from
 * the last entry back, so that the entry it goes before is already in place.
 */
function arrange<T extends { id: string }>(
  wanted: readonly T[],
  now: readonly { id: string }[],
  place: (entry: T, before: { before?: string }) => DraftOp,
): DraftOp[] {
  const rank = new Map(wanted.map((entry, i) => [entry.id, i]));
  const order = now.flatMap((entry) => rank.get(entry.id) ?? []);
  const stays = longestRising(order);
  const ops: DraftOp[] = [];
  for (let i = wanted.length - 1; i >= 0; i--) {
    if (stays.has(i)) continue;
    const next = wanted.at(i + 1)?.id;
    ops.push(place(wanted[i], next ? { before: next } : {}));
  }
  return ops;
}

/** The values in the longest strictly increasing subsequence of `values`. */
function longestRising(values: readonly number[]): Set<number> {
  const length = values.map(() => 1);
  const previous = values.map(() => -1);
  values.forEach((value, i) => {
    for (let j = 0; j < i; j++) {
      if (values[j] < value && length[j] + 1 > length[i]) {
        length[i] = length[j] + 1;
        previous[i] = j;
      }
    }
  });
  const run = new Set<number>();
  let at = length.indexOf(Math.max(0, ...length));
  while (at >= 0) {
    run.add(values[at]);
    at = previous[at];
  }
  return run;
}

function eventsOf(trip: Trip): Map<string, { day: Day; event: TripEvent }> {
  return new Map(
    trip.days.flatMap((day) =>
      day.events.map((event) => [event.id, { day, event }] as const),
    ),
  );
}

/** Each place that holds items, with its items in order and with their kinds. */
function containersOf(
  trip: Trip,
): Map<string, { place: ItemPlace; items: Item[] }> {
  const containers = new Map<string, { place: ItemPlace; items: Item[] }>();
  for (const day of trip.days) {
    for (const event of day.events) {
      containers.set(`event:${event.id}`, {
        place: { eventId: event.id },
        items: event.items,
      });
    }
    for (const { list, items } of dayLists(day)) {
      containers.set(`list:${day.id}:${list}`, {
        place: { dayId: day.id, list },
        items,
      });
    }
  }
  return containers;
}

function itemsOf(trip: Trip): Map<string, { item: Item }> {
  return new Map(
    [...containersOf(trip).values()].flatMap(({ items }) =>
      items.map((item) => [item.id, { item }] as const),
    ),
  );
}

function newEvent({ id, time, text, highlight }: TripEvent) {
  return {
    id,
    time,
    ...(text && { text }),
    ...(highlight && { highlight }),
  };
}

function isEmpty(event: TripEvent) {
  return !event.text && !event.highlight && event.items.length === 0;
}

/** The fields among `keys` that differ, each with its value in `to`, or null to clear it. */
function changed<T extends object, K extends keyof T>(
  from: T,
  to: T,
  keys: readonly K[],
): { [P in K]?: NonNullable<T[P]> | null } | undefined {
  const fields: { [P in K]?: NonNullable<T[P]> | null } = {};
  for (const key of keys) {
    if (!same(from[key], to[key])) fields[key] = to[key] ?? null;
  }
  return Object.keys(fields).length > 0 ? fields : undefined;
}

function same(a: unknown, b: unknown) {
  return digest(a ?? null) === digest(b ?? null);
}
