import { describe, expect, it } from "vitest";
import sample from "../sample-trip.json";
import { tripSchema } from "../trip-schema.ts";
import type { Trip } from "../types.ts";
import { applyOps, withExpect, type DraftOp } from "./apply-ops.ts";
import { digest } from "./digest.ts";
import { newTrip } from "./new-trip.ts";
import type { ItemPatch } from "./op-schema.ts";
import { removeItemOps, stayNightsOps } from "./stay-nights-ops.ts";

const lisbon = tripSchema.parse(sample);

function apply(trip: Trip, drafts: DraftOp[]) {
  return applyOps(trip, withExpect(trip, drafts));
}

function applied(trip: Trip, drafts: DraftOp[]): Trip {
  const result = apply(trip, drafts);
  if (result.status !== "applied") {
    throw new Error(`Not applied: ${JSON.stringify(result)}`);
  }
  return result.trip;
}

const plans = (trip: Trip) => trip.days.map((day) => [day.date, day.id]);
function day(trip: Trip, id: string) {
  const found = trip.days.find((d) => d.id === id);
  if (!found) throw new Error(`No day ${id}.`);
  return found;
}

describe("trip", () => {
  it("sets details, and moves every day by the same number of days with the first date", () => {
    const trip = applied(lisbon, [
      { op: "setTrip", fields: { title: "Porto first", subtitle: null } },
      { op: "setFirstDate", date: "2027-05-01" },
    ]);
    expect(trip.title).toBe("Porto first");
    expect(trip.subtitle).toBeUndefined();
    expect(trip.days.map((d) => d.date)).toEqual([
      "2027-05-01",
      "2027-05-02",
      "2027-05-03",
      "2027-05-04",
      "2027-05-05",
    ]);
  });
});

describe("days", () => {
  it("adds an empty day where asked and moves each later day one date later", () => {
    const trip = applied(lisbon, [
      { op: "addDay", id: "restday", before: "day2sample" },
    ]);
    expect(plans(trip)).toEqual([
      ["2027-04-16", "day0sample"],
      ["2027-04-17", "day1sample"],
      ["2027-04-18", "restday"],
      ["2027-04-19", "day2sample"],
      ["2027-04-20", "day3sample"],
      ["2027-04-21", "day4sample"],
    ]);
    expect(day(trip, "restday").title).toBeUndefined();
  });

  it("removes a day, moves each later day one date earlier, and removes the travelers' presence on that day", () => {
    const trip = applied(lisbon, [{ op: "removeDay", id: "day1sample" }]);
    expect(plans(trip)).toEqual([
      ["2027-04-16", "day0sample"],
      ["2027-04-17", "day2sample"],
      ["2027-04-18", "day3sample"],
      ["2027-04-19", "day4sample"],
    ]);
    expect(trip.travelers.find((p) => p.id === "rita")?.days).toEqual({
      day2sample: "home",
    });
  });

  it("moves a day to a new position, and the dates stay where they were", () => {
    const trip = applied(lisbon, [
      { op: "moveDay", id: "day4sample", before: "day1sample" },
    ]);
    expect(plans(trip)).toEqual([
      ["2027-04-16", "day0sample"],
      ["2027-04-17", "day4sample"],
      ["2027-04-18", "day1sample"],
      ["2027-04-19", "day2sample"],
      ["2027-04-20", "day3sample"],
    ]);
  });

  it("keeps at least one day", () => {
    const one = newTrip({
      title: "A day out",
      firstDate: "2027-01-01",
      days: 1,
      timeZone: "Europe/Lisbon",
      language: "en",
    });
    const result = apply(one, [{ op: "removeDay", id: one.days[0].id }]);
    expect(result).toMatchObject({ status: "denied", index: 0 });
  });
});

describe("stays", () => {
  it("gives a stay its own copy of a night that is gone or now later", () => {
    const removed = applied(lisbon, [{ op: "removeDay", id: "day0sample" }]);
    const sintra = day(removed, "day1sample").night;
    expect(sintra.sameLodgingAs).toBeUndefined();
    expect(sintra.lodging.map((l) => l.name)).toEqual(["Baixa House"]);
    expect(sintra.lodging[0].id).not.toBe("l0baixa");

    const moved = applied(lisbon, [
      { op: "moveDay", id: "day3sample", before: "day2sample" },
    ]);
    expect(day(moved, "day3sample").night.sameLodgingAs).toBeUndefined();
    expect(day(moved, "day3sample").night.lodging.map((l) => l.name)).toEqual([
      "Casa do Douro",
    ]);
    // Every caller makes the same ids for the copies.
    expect(applied(lisbon, [{ op: "removeDay", id: "day0sample" }])).toEqual(
      removed,
    );
  });

  it("sets the summary, note and booking link of a stay", () => {
    const trip = applied(lisbon, [
      {
        op: "setNight",
        dayId: "day4sample",
        fields: { summary: "Airport hotel", note: null },
      },
    ]);
    expect(day(trip, "day4sample").night).toEqual({
      summary: "Airport hotel",
      lodging: [],
    });
  });

  // Another member added a hostel to the last night, and a stale view
  // then made the stay before it last one night more, which hid the hostel.
  it("denies a repeat of a night that has gained a stay since the sender saw it", () => {
    const stale = withExpect(
      lisbon,
      stayNightsOps(lisbon, {
        dayId: "day2sample",
        nights: 3,
        name: "Casa do Douro",
      }),
    );
    const withHostel = applied(lisbon, [
      {
        op: "addItem",
        to: { dayId: "day4sample", list: "lodging" },
        item: { id: "l4hostel", type: "lodging", name: "Airport hostel" },
      },
    ]);
    expect(applyOps(lisbon, stale).status).toBe("applied");
    expect(applyOps(withHostel, stale).status).toBe("conflict");
  });

  it("denies ending the nights of a stay when its day has gained another stay", () => {
    const stale = withExpect(lisbon, removeItemOps(lisbon, "l0baixa"));
    const withSecond = applied(lisbon, [
      {
        op: "addItem",
        to: { dayId: "day0sample", list: "lodging" },
        item: { id: "l0second", type: "lodging", name: "Rossio Rooms" },
      },
    ]);
    expect(applyOps(lisbon, stale).status).toBe("applied");
    expect(applyOps(withSecond, stale).status).toBe("conflict");
  });

  it("gives a conflict to a `setNight` from an editor that was open before `expect` covered the lodging", () => {
    const { lodging: _lodging, ...own } = day(lisbon, "day4sample").night;
    const older = [
      {
        op: "setNight",
        dayId: "day4sample",
        fields: { note: null },
        expect: digest(own),
      },
    ] as const;
    expect(applyOps(lisbon, older).status).toBe("conflict");
  });
});

describe("events", () => {
  it("adds, sets, moves and removes an event", () => {
    const trip = applied(lisbon, [
      {
        op: "addEvent",
        dayId: "day1sample",
        event: { id: "m1lunch", time: "13:00", text: "Lunch in Sintra" },
      },
      { op: "setEvent", id: "m1lunch", fields: { time: "13:30" } },
      { op: "moveEvent", id: "m1backup", dayId: "day2sample" },
      { op: "removeEvent", id: "m0metro" },
    ]);
    expect(day(trip, "day1sample").events.map((m) => [m.id, m.time])).toEqual([
      ["m1signs", "morning"],
      ["m1lunch", "13:30"],
    ]);
    expect(day(trip, "day2sample").events.at(-1)?.id).toBe("m1backup");
    expect(day(trip, "day0sample").events.map((m) => m.id)).not.toContain(
      "m0metro",
    );
  });

  it("moves a meal to a new time in one batch, and drops the event it leaves empty", () => {
    const withSnack = applied(lisbon, [
      {
        op: "addEvent",
        dayId: "day2sample",
        event: { id: "m2snack", time: "16:00" },
      },
      {
        op: "addItem",
        to: { eventId: "m2snack" },
        item: { id: "i2nata", type: "restaurant", name: "Manteigaria" },
      },
    ]);
    const later = applied(withSnack, [
      {
        op: "addEvent",
        dayId: "day2sample",
        event: { id: "m2late", time: "16:30" },
      },
      { op: "moveItem", id: "i2nata", to: { eventId: "m2late" } },
    ]);
    const events = day(later, "day2sample").events;
    expect(events.map((m) => m.id)).not.toContain("m2snack");
    expect(events.find((m) => m.id === "m2late")?.items).toEqual([
      {
        id: "i2nata",
        type: "restaurant",
        name: "Manteigaria",
        query: "Manteigaria",
      },
    ]);
    // An event that keeps its text stays when its items go.
    const emptied = applied(lisbon, [{ op: "removeItem", id: "i0metro" }]);
    expect(day(emptied, "day0sample").events.map((m) => m.id)).toContain(
      "m0metro",
    );
  });

  it("keeps an event that a batch adds with nothing in it, for a later save to fill", () => {
    const added = applied(lisbon, [
      {
        op: "addEvent",
        dayId: "day2sample",
        event: { id: "m2snack", time: "16:00" },
        before: "m2checkin",
      },
    ]);
    expect(day(added, "day2sample").events.map((m) => m.id)).toEqual([
      "m2out",
      "m2train",
      "m2snack",
      "m2checkin",
      "m2evening",
    ]);
  });
});

describe("items", () => {
  it("adds an item with a name only, and finds it on a map by that name", () => {
    const trip = applied(lisbon, [
      {
        op: "addItem",
        to: { dayId: "day3sample", list: "places" },
        item: { id: "p3lello", type: "place", name: "Livraria Lello" },
      },
    ]);
    expect(day(trip, "day3sample").places).toEqual([
      { id: "p3lello", name: "Livraria Lello", query: "Livraria Lello" },
    ]);
  });

  it("sets fields, where the map search follows a name it equalled, and never changes the kind", () => {
    const added = applied(lisbon, [
      {
        op: "addItem",
        to: { dayId: "day3sample", list: "places" },
        item: { id: "p3lello", type: "place", name: "Lello" },
      },
    ]);
    const renamed = applied(added, [
      {
        op: "setItem",
        id: "p3lello",
        fields: { name: "Livraria Lello", note: "Buy a ticket first" },
      },
    ]);
    expect(day(renamed, "day3sample").places[0]).toEqual({
      id: "p3lello",
      name: "Livraria Lello",
      query: "Livraria Lello",
      note: "Buy a ticket first",
    });
    const retyped = apply(added, [
      {
        op: "setItem",
        id: "p3lello",
        fields: JSON.parse('{"type":"tip"}') as ItemPatch,
      },
    ]);
    expect(retyped).toMatchObject({ status: "denied", index: 0 });
  });

  it("moves an item to a list that holds its kind, before an item or at the end when that item is gone", () => {
    const trip = applied(lisbon, [
      {
        op: "moveItem",
        id: "i0taberna",
        to: { dayId: "day0sample", list: "restaurants" },
        before: "r0pasteis",
      },
      {
        op: "moveItem",
        id: "i0castle",
        to: { dayId: "day3sample", list: "places" },
        before: "nosuchitem",
      },
    ]);
    expect(day(trip, "day0sample").restaurants.map((r) => r.id)).toEqual([
      "i0taberna",
      "r0pasteis",
    ]);
    expect(day(trip, "day0sample").restaurants[0]).not.toHaveProperty("type");
    expect(day(trip, "day3sample").places.map((p) => p.id)).toEqual([
      "i0castle",
    ]);
    const wrongList = apply(lisbon, [
      {
        op: "moveItem",
        id: "i0flight",
        to: { dayId: "day0sample", list: "places" },
      },
    ]);
    expect(wrongList).toMatchObject({ status: "denied", index: 0 });
  });

  it("removes an item", () => {
    const trip = applied(lisbon, [{ op: "removeItem", id: "l2douro" }]);
    expect(day(trip, "day2sample").night.lodging).toEqual([]);
  });
});

describe("a batch", () => {
  it("applies all or none, and names the op that cannot apply and why", () => {
    const before = structuredClone(lisbon);
    const result = apply(lisbon, [
      { op: "setTrip", fields: { title: "Changed" } },
      { op: "setItem", id: "i0castle", fields: { name: null } },
    ]);
    expect(result).toMatchObject({ status: "denied", index: 1 });
    expect(result.status === "denied" && result.reason).toMatch(/name/);
    expect(lisbon).toEqual(before);
  });

  it("applies two changes to one thing when the first has text that the schema trims", () => {
    const trip = applied(lisbon, [
      { op: "setDay", id: "day0sample", fields: { title: " Rome " } },
      {
        op: "setDay",
        id: "day0sample",
        fields: { routeSummary: "Rome → Ostia" },
      },
    ]);
    expect(day(trip, "day0sample")).toMatchObject({
      title: "Rome",
      routeSummary: "Rome → Ostia",
    });
  });

  it("denies a link that is not an http or https address with no user name or password, from any op that sets one", () => {
    for (const drafts of [
      [
        {
          op: "setItem",
          id: "i0belcanto",
          fields: { website: "javascript:alert(1)" },
        },
      ],
      [
        {
          op: "addItem",
          to: { dayId: "day0sample", list: "restaurants" },
          item: {
            id: "newplace",
            type: "restaurant",
            name: "Tasca",
            menu: "data:text/html,<script>alert(1)</script>",
          },
        },
      ],
      [
        {
          op: "setNight",
          dayId: "day0sample",
          fields: { bookingUrl: "https://me:secret@booking.example.com/" },
        },
      ],
    ] satisfies DraftOp[][]) {
      const result = apply(lisbon, drafts);
      expect(result).toMatchObject({ status: "denied", index: 0 });
      expect(result.status === "denied" && result.reason).toMatch(/http/);
    }

    const trip = applied(lisbon, [
      {
        op: "setItem",
        id: "i0flight",
        fields: { track: "https://fr24.com/x" },
      },
      { op: "setItem", id: "i0belcanto", fields: { website: null } },
    ]);
    expect(JSON.stringify(trip)).toContain("https://fr24.com/x");
  });

  it("denies a batch that makes a trip the schema denies", () => {
    const result = apply(lisbon, [{ op: "addDay", id: "day0sample" }]);
    expect(result).toMatchObject({ status: "denied", index: 0 });
    expect(result.status === "denied" && result.reason).toMatch(/Duplicate/);
  });

  it("gives a conflict for a change to a thing that someone else changed, and applies it when sent again with the current `expect`", () => {
    const mine = withExpect(lisbon, [
      { op: "setItem", id: "i0castle", fields: { note: "Go early" } },
    ]);
    const theirs = applied(lisbon, [
      { op: "setItem", id: "i0castle", fields: { note: "Closed on Mondays" } },
    ]);

    const conflict = applyOps(theirs, mine);
    expect(conflict).toMatchObject({
      status: "conflict",
      index: 0,
      current: { id: "i0castle", note: "Closed on Mondays" },
    });
    const [op] = mine;
    if (conflict.status !== "conflict" || conflict.expect === null) return;
    if (op.op !== "setItem") return;

    const useMine = applyOps(theirs, [{ ...op, expect: conflict.expect }]);
    expect(useMine.status).toBe("applied");
    const castle =
      useMine.status === "applied" &&
      useMine.trip.days[0].events
        .flatMap((m) => m.items)
        .find((item) => item.id === "i0castle");
    expect(castle).toMatchObject({ note: "Go early" });

    // A change to another thing does not stand in the way.
    const other = applied(lisbon, [
      { op: "setItem", id: "i0view", fields: { note: "Best at dusk" } },
    ]);
    expect(applyOps(other, mine).status).toBe("applied");
    // A thing that is gone gives a conflict whose `current` is null.
    const gone = applied(lisbon, [{ op: "removeItem", id: "i0castle" }]);
    expect(applyOps(gone, mine)).toMatchObject({
      status: "conflict",
      current: null,
      expect: null,
    });
  });

  it("gives a conflict for a remove or a move of a thing that someone else put in a different place, but not when only its neighbour moved", () => {
    const remove = withExpect(lisbon, [{ op: "removeItem", id: "p0lx" }]);
    const move = withExpect(lisbon, [
      {
        op: "moveItem",
        id: "p0lx",
        to: { dayId: "day2sample", list: "places" },
      },
    ]);
    const itemMoved = applied(lisbon, [
      {
        op: "moveItem",
        id: "p0lx",
        to: { dayId: "day1sample", list: "places" },
      },
    ]);
    expect(applyOps(itemMoved, remove).status).toBe("conflict");
    expect(applyOps(itemMoved, move).status).toBe("conflict");

    const removeEvent = withExpect(lisbon, [
      { op: "removeEvent", id: "m1backup" },
    ]);
    const eventMoved = applied(lisbon, [
      { op: "moveEvent", id: "m1backup", dayId: "day2sample" },
    ]);
    expect(applyOps(eventMoved, removeEvent).status).toBe("conflict");

    // The castle and the view are in one event. The castle goes last.
    const removeView = withExpect(lisbon, [{ op: "removeItem", id: "i0view" }]);
    const neighbourMoved = applied(lisbon, [
      { op: "moveItem", id: "i0castle", to: { eventId: "m0afternoon" } },
    ]);
    expect(applyOps(neighbourMoved, removeView).status).toBe("applied");
  });

  it("gives a conflict for the removal of a day on which someone else marked a traveler present", () => {
    const added = applied(lisbon, [{ op: "addDay", id: "restday" }]);
    const remove = withExpect(added, [{ op: "removeDay", id: "restday" }]);
    const marked = applied(added, [
      {
        op: "setPresence",
        dayId: "restday",
        travelerId: "ana",
        presence: "present",
      },
    ]);
    expect(applyOps(marked, remove).status).toBe("conflict");
    expect(applyOps(added, remove).status).toBe("applied");
  });

  it("accepts the `expect` of an editor that was open before it covered where a thing is, for a move or a remove", () => {
    const castle = lisbon.days[0].events
      .flatMap((event) => event.items)
      .find((item) => item.id === "i0castle");
    const older = [
      { op: "removeItem", id: "i0castle", expect: digest(castle) },
    ] as const;
    expect(applyOps(lisbon, older).status).toBe("applied");
    const changed = applied(lisbon, [
      { op: "setItem", id: "i0castle", fields: { note: "Closed on Mondays" } },
    ]);
    expect(applyOps(changed, older).status).toBe("conflict");
  });
});
