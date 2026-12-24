import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { getStatus } from "../book/get-status.ts";
import {
  fills,
  tradeLogEntries,
  teamSessions,
  orderNotes,
  orders,
} from "../fund-schema.ts";
import { derivePortfolio } from "../ledger/derive-portfolio.ts";
import { loadLedger } from "../ledger/load-ledger.ts";
import { RUNNER_TOOL_INPUTS } from "../runner/runner-tool-inputs.ts";
import { seed } from "../testing/seed.ts";
import { getOrders } from "../trading/get-orders.ts";
import type { Order } from "../types.ts";
import { loadInvestorNotes } from "../views/load-investor-notes.ts";
import { addInvestorNote } from "./add-investor-note.ts";
import { addOrderNote } from "./add-order-note.ts";
import { editFill } from "./edit-fill.ts";
import { getInvestorNotes } from "./get-investor-notes.ts";
import { investorNotes } from "./investor-notes-schema.ts";
import { recordFill } from "./record-fill.ts";
import { removeFill } from "./remove-fill.ts";

let db: TestDb;
let teamSessionId: string;
/** An AAPL buy of 10 shares at a limit of $199, from 2026-11-02 to 2026-11-04. */
let buy: Order;
/** A time after the sells of the tests, so that no fill date is in the future. */
const AFTER_SELLS = new Date("2026-12-04T22:00:00Z");

beforeEach(async () => {
  db = await createTestDb();
  await seed.instruments(db);
  teamSessionId = (await seed.teamSession(db, "2026-11-02")).id;
  buy = await seed.order(db, {
    teamSessionId,
    symbol: "AAPL",
    side: "buy",
    quantity: 10,
    limitPrice: 199,
    placedFor: "2026-11-02",
    validUntil: "2026-11-04",
  });
});

afterEach(async () => {
  await db.close();
});

const orderNow = async (id: string) =>
  (await db.select().from(orders).where(eq(orders.id, id)))[0];

const sellOrder = (placedFor: string, quantity: number) =>
  seed.order(db, {
    teamSessionId,
    symbol: "AAPL",
    side: "sell",
    quantity,
    limitPrice: 190,
    placedFor,
    validUntil: placedFor,
  });

describe("recordFill", () => {
  it("fills an order that the PM placed with no sign-off, and never a proposal that no one approved", async () => {
    expect(buy).toMatchObject({ status: "open", signedBy: null });
    await recordFill(db, {
      orderId: buy.id,
      quantity: 10,
      price: 198,
      fee: 1,
      filledOn: "2026-11-02",
      now: AFTER_SELLS,
    });
    expect(await orderNow(buy.id)).toMatchObject({ status: "filled" });

    const proposed = await seed.order(db, {
      teamSessionId,
      symbol: "AAPL",
      side: "buy",
      quantity: 1,
      limitPrice: 199,
      placedFor: "2026-11-02",
      validUntil: "2026-11-04",
      status: "proposed",
    });
    await expect(
      recordFill(db, {
        orderId: proposed.id,
        quantity: 1,
        price: 198,
        fee: 1,
        filledOn: "2026-11-03",
        now: AFTER_SELLS,
      }),
    ).rejects.toMatchObject({ status: 409 });
  });

  it("denies a fill that the order could not have had", async () => {
    const fill = (patch: Partial<Parameters<typeof recordFill>[1]>) =>
      recordFill(db, {
        orderId: buy.id,
        quantity: 10,
        price: 198,
        fee: 1,
        filledOn: "2026-11-02",
        ...patch,
      });
    await expect(fill({ quantity: 11 })).rejects.toMatchObject({ status: 400 });
    await expect(fill({ quantity: 2.5 })).rejects.toMatchObject({
      status: 400,
    });
    await expect(fill({ filledOn: "2026-11-05" })).rejects.toMatchObject({
      status: 400,
    });
    await expect(fill({ price: 199.5 })).rejects.toMatchObject({ status: 400 });
    expect(await db.select().from(fills)).toEqual([]);
  });

  it("leaves the rest of a partial fill open, takes fills up to the order's quantity, and keeps new shares unsellable for 30 days", async () => {
    const fill = (quantity: number, filledOn: string) =>
      recordFill(db, {
        orderId: buy.id,
        quantity,
        price: 198.5,
        fee: 1,
        filledOn,
        now: AFTER_SELLS,
      });
    await fill(8, "2026-11-03");
    expect(await orderNow(buy.id)).toMatchObject({
      status: "open",
      resolvedAt: null,
    });
    await expect(fill(3, "2026-11-04")).rejects.toMatchObject({ status: 400 });
    await fill(2, "2026-11-04");
    expect(await orderNow(buy.id)).toMatchObject({ status: "filled" });
    expect(
      (await db.select().from(fills)).map((row) => row.quantity).sort(),
    ).toEqual([2, 8]);

    const early = await sellOrder("2026-12-02", 1);
    await expect(
      recordFill(db, {
        orderId: early.id,
        quantity: 1,
        price: 195,
        fee: 1,
        filledOn: early.placedFor,
        now: AFTER_SELLS,
      }),
    ).rejects.toMatchObject({ status: 409 });
    const sellable = await sellOrder("2026-12-04", 10);
    await recordFill(db, {
      orderId: sellable.id,
      quantity: 10,
      price: 195,
      fee: 1,
      filledOn: sellable.placedFor,
      now: AFTER_SELLS,
    });
    const filled = await db
      .select()
      .from(tradeLogEntries)
      .where(eq(tradeLogEntries.kind, "filled"));
    expect(filled).toHaveLength(3);
  });

  it("accepts a commission that the broker shows in fractions of a cent, and rounds it to the cent", async () => {
    const { fillId } = await recordFill(db, {
      orderId: buy.id,
      quantity: 10,
      price: 198,
      fee: 1.000087,
      filledOn: "2026-11-02",
      now: AFTER_SELLS,
    });
    expect((await db.select().from(fills))[0].fee).toBe(1);

    await editFill(db, {
      fillId,
      quantity: 10,
      price: 198,
      fee: 1.006,
      filledOn: "2026-11-02",
      now: AFTER_SELLS,
    });
    expect((await db.select().from(fills))[0].fee).toBe(1.01);
  });

  it("accepts a fill dated after the order's last day, and reads the order as expired until it is full", async () => {
    const after = new Date("2026-11-06T22:00:00Z");
    const expiredIds = async () =>
      (await getOrders(db, { status: ["expired"] }, { now: after })).map(
        (order) => order.id,
      );
    expect(await expiredIds()).toEqual([buy.id]);
    await recordFill(db, {
      orderId: buy.id,
      quantity: 4,
      price: 198,
      fee: 1,
      filledOn: "2026-11-04",
      now: after,
    });
    expect(await expiredIds()).toEqual([buy.id]);
    await recordFill(db, {
      orderId: buy.id,
      quantity: 6,
      price: 198,
      fee: 1,
      filledOn: "2026-11-04",
      now: after,
    });
    expect(await expiredIds()).toEqual([]);
  });

  it("records a partial fill once when two devices send it at once, and denies different values, returning the fill to edit", async () => {
    const send = (quantity: number, seen: readonly string[], note?: string) =>
      recordFill(db, {
        orderId: buy.id,
        quantity,
        price: 198,
        fee: 1,
        filledOn: "2026-11-02",
        note,
        seen,
        now: AFTER_SELLS,
      });
    const first = await send(4, [], "Filled in parts.");
    expect(await send(4, [], "Filled in parts.")).toEqual(first);
    await expect(send(5, [])).rejects.toMatchObject({
      status: 409,
      recorded: { fillId: first.fillId },
    });
    await send(5, [first.fillId]);

    expect(
      (await db.select().from(fills)).map((row) => row.quantity).sort(),
    ).toEqual([4, 5]);
    expect(await db.select().from(orderNotes)).toHaveLength(1);
  });
});

describe("removeFill", () => {
  it("deletes only the fill: the order is open again for its shares, and nothing else is written", async () => {
    await recordFill(db, {
      orderId: buy.id,
      quantity: 10,
      price: 198,
      fee: 1,
      filledOn: "2026-11-03",
      now: AFTER_SELLS,
    });
    const [fill] = await db.select().from(fills);
    await removeFill(db, { fillId: fill.id, now: AFTER_SELLS });
    expect(await db.select().from(fills)).toEqual([]);
    expect(await orderNow(buy.id)).toMatchObject({
      status: "open",
      resolvedAt: null,
    });
    expect(
      await db
        .select()
        .from(tradeLogEntries)
        .where(eq(tradeLogEntries.orderId, buy.id)),
    ).toEqual([]);
  });

  it("returns the cash and removes the shares from the holding, and editing a fill above the order's quantity is denied", async () => {
    const book = async () =>
      derivePortfolio({ ...(await loadLedger(db)), asOf: "2026-11-30" });
    const record = (quantity: number) =>
      recordFill(db, {
        orderId: buy.id,
        quantity,
        price: 198,
        fee: 1,
        filledOn: "2026-11-03",
        now: AFTER_SELLS,
      });
    const before = await book();
    await record(8);
    const { fillId } = await record(2);
    await expect(
      editFill(db, {
        fillId,
        quantity: 3,
        price: 198,
        fee: 1,
        filledOn: "2026-11-03",
        now: AFTER_SELLS,
      }),
    ).rejects.toMatchObject({ status: 400 });

    await removeFill(db, { fillId, now: AFTER_SELLS });
    const after = await book();
    expect(after.positions).toMatchObject([{ symbol: "AAPL", quantity: 8 }]);
    expect(after.cash).toBeCloseTo(before.cash - (8 * 198 + 1), 6);
    expect(await orderNow(buy.id)).toMatchObject({ status: "open" });
    expect(
      (await getOrders(db, { status: ["expired"] }, { now: AFTER_SELLS })).map(
        (order) => [order.id, order.filledQuantity],
      ),
    ).toEqual([[buy.id, 8]]);
  });
});

describe("order notes", () => {
  it("stores a note on an order whether or not it has a fill, gives it to the team, and counts the notes made since the previous team session began, as it counts the investor's notes", async () => {
    const at = (iso: string) => new Date(iso);
    const [previous] = await db
      .insert(teamSessions)
      .values({
        date: "2026-11-03",
        status: "closed",
        minutes: "What the session did.",
        openedAt: at("2026-11-03T12:00:00Z"),
      })
      .returning();
    await addOrderNote(db, {
      orderId: buy.id,
      body: "Before the previous session.",
      now: at("2026-11-03T11:00:00Z"),
    });
    await recordFill(db, {
      orderId: buy.id,
      quantity: 4,
      price: 198,
      fee: 1,
      filledOn: "2026-11-03",
      note: "The broker filled only part of it.",
      now: at("2026-11-03T21:00:00Z"),
    });
    await addOrderNote(db, {
      orderId: buy.id,
      body: "  Leave the rest working.  ",
      now: at("2026-11-04T01:00:00Z"),
    });
    await expect(
      addOrderNote(db, { orderId: buy.id, body: "  " }),
    ).rejects.toMatchObject({ status: 400 });
    await addInvestorNote(db, {
      body: "Before the previous session.",
      now: at("2026-11-03T11:00:00Z"),
    });
    await addInvestorNote(db, {
      body: "After the previous session began.",
      now: at("2026-11-03T22:00:00Z"),
    });

    const [current] = await db
      .insert(teamSessions)
      .values({
        date: "2026-11-04",
        status: "open",
        openedAt: at("2026-11-04T12:00:00Z"),
      })
      .returning();
    const [order] = await getOrders(db, {}, { now: AFTER_SELLS });
    expect(order.notesFromTheTradingDesk.map((n) => n.note)).toEqual([
      "Before the previous session.",
      "The broker filled only part of it.",
      "Leave the rest working.",
    ]);
    const counted = (teamSessionId: string | null) =>
      getStatus(db, {
        agent: { id: "pm" },
        teamSessionId,
        now: AFTER_SELLS,
      }).then((status) => [
        status.notesFromTheTradingDeskSincePreviousSession,
        status.notesFromTheInvestorSincePreviousSession,
      ]);
    expect(await counted(current.id)).toEqual([2, 1]);
    expect(await counted(previous.id)).toEqual([3, 2]);
  });

  it("keeps the notes to the former team, and every note on its orders, from the agents, and shows them to the investor", async () => {
    await addInvestorNote(db, { body: "Ask the analysts first." });
    await addOrderNote(db, { orderId: buy.id, body: "Mind the hurdle." });
    await db.update(investorNotes).set({ archived: true });
    await db.update(orderNotes).set({ archived: true });
    await addInvestorNote(db, { body: "Hold more cash." });
    await addOrderNote(db, { orderId: buy.id, body: "Leave it working." });

    const deskNotes = async () =>
      (
        await getOrders(db, {}, { now: AFTER_SELLS })
      )[0].notesFromTheTradingDesk.map((n) => n.note);
    const counted = () =>
      getStatus(db, { agent: { id: "pm" }, now: AFTER_SELLS }).then(
        (status) => [
          status.notesFromTheTradingDeskSincePreviousSession,
          status.notesFromTheInvestorSincePreviousSession,
        ],
      );
    expect((await getInvestorNotes(db, null)).map((n) => n.body)).toEqual([
      "Hold more cash.",
    ]);
    expect(await deskNotes()).toEqual(["Leave it working."]);
    expect(await counted()).toEqual([1, 1]);

    await db.update(orders).set({ archived: true });
    expect(await deskNotes()).toEqual([]);
    expect(await counted()).toEqual([0, 1]);
    const bodies = async (archived: boolean) =>
      (await loadInvestorNotes(db, { archived })).map((n) => n.body);
    expect(await bodies(false)).toEqual(["Hold more cash."]);
    expect(await bodies(true)).toEqual(["Ask the analysts first."]);
  });

  it("gives a note from the investor to one session, and again only when that session stopped before its summary", async () => {
    const began = (day: string, minutes: string | null) =>
      db
        .insert(teamSessions)
        .values({
          date: day,
          status: "closed",
          minutes,
          openedAt: new Date(`${day}T12:00:00Z`),
        })
        .returning()
        .then(([session]) => session.id);
    const read = async (session: string | null) =>
      (await getInvestorNotes(db, session)).map((note) => note.body);
    await addInvestorNote(db, {
      body: "Look at the views again.",
      now: new Date("2026-11-04T09:00:00Z"),
    });

    const stopped = await began("2026-11-04", null);
    const finished = await began("2026-11-05", "What the session did.");
    const later = await began("2026-11-06", null);
    expect(await read(stopped)).toEqual(["Look at the views again."]);
    expect(await read(finished)).toEqual(["Look at the views again."]);
    expect(await read(later)).toEqual([]);

    await addInvestorNote(db, {
      body: "Written after them all.",
      now: new Date("2026-11-07T09:00:00Z"),
    });
    expect(await read(null)).toEqual(["Written after them all."]);
  });

  it("delivers each note at the first later session of its own team", async () => {
    await db.update(teamSessions).set({ archived: true });
    const current = await seed.teamSession(db, "2026-11-05");
    await addInvestorNote(db, {
      body: "To the former team, before its session.",
      now: new Date("2026-11-01T20:00:00Z"),
    });
    await addInvestorNote(db, {
      body: "To the former team, after its last session.",
      now: new Date("2026-11-03T20:00:00Z"),
    });
    await db.update(investorNotes).set({ archived: true });
    await addInvestorNote(db, {
      body: "To the current team, before the former team's session.",
      now: new Date("2026-11-01T20:00:00Z"),
    });
    await addInvestorNote(db, {
      body: "To the current team, after its last session.",
      now: new Date("2026-11-06T20:00:00Z"),
    });

    const [former] = await db
      .select({ openedAt: teamSessions.openedAt })
      .from(teamSessions)
      .where(eq(teamSessions.id, teamSessionId));
    const deliveries = (
      notes: { body: string; deliveredAt: string | null }[],
    ) => Object.fromEntries(notes.map((n) => [n.body, n.deliveredAt]));
    expect(
      deliveries(await loadInvestorNotes(db, { archived: false })),
    ).toEqual({
      "To the current team, before the former team's session.":
        current.openedAt.toISOString(),
      "To the current team, after its last session.": null,
    });
    const deliveredInLatest = async (sessions: number) =>
      (await loadInvestorNotes(db, { archived: false, sessions })).map(
        (note) => note.body,
      );
    expect(await deliveredInLatest(1)).toHaveLength(2);
    await seed.teamSession(db, "2026-11-07");
    expect(await deliveredInLatest(1)).toEqual([
      "To the current team, after its last session.",
    ]);
    expect(await deliveredInLatest(3)).toHaveLength(2);
    expect(deliveries(await loadInvestorNotes(db, { archived: true }))).toEqual(
      {
        "To the former team, after its last session.": null,
        "To the former team, before its session.":
          former.openedAt.toISOString(),
      },
    );
  });

  it("shows, through get_orders with no filter, every note that the index counts, on a filled order and on an order past its last day", async () => {
    await recordFill(db, {
      orderId: buy.id,
      quantity: 10,
      price: 198,
      fee: 1,
      filledOn: "2026-11-03",
      now: AFTER_SELLS,
    });
    const lapsed = await seed.order(db, {
      teamSessionId,
      symbol: "MSFT",
      side: "buy",
      quantity: 1,
      limitPrice: 400,
      placedFor: "2026-11-02",
      validUntil: "2026-11-02",
    });
    await addOrderNote(db, {
      orderId: buy.id,
      body: "Filled at the open.",
      now: AFTER_SELLS,
    });
    await addOrderNote(db, {
      orderId: lapsed.id,
      body: "The broker never took it.",
      now: AFTER_SELLS,
    });
    const status = await getStatus(db, {
      agent: { id: "pm" },
      teamSessionId: null,
      now: AFTER_SELLS,
    });
    const orders = await getOrders(
      db,
      RUNNER_TOOL_INPUTS.get_orders.input.parse({}),
      { now: AFTER_SELLS },
    );
    expect(
      orders.map((order) => [
        order.status,
        order.notesFromTheTradingDesk.length,
      ]),
    ).toEqual(
      expect.arrayContaining([
        ["filled", 1],
        ["expired", 1],
      ]),
    );
    expect(
      orders.flatMap((order) => order.notesFromTheTradingDesk),
    ).toHaveLength(status.notesFromTheTradingDeskSincePreviousSession);
  });
});
