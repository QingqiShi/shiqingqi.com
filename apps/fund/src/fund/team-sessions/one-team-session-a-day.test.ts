import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { getStatus } from "../book/get-status.ts";
import { editFill } from "../desk/edit-fill.ts";
import { removeFill } from "../desk/remove-fill.ts";
import { instruments, orders } from "../fund-schema.ts";
import { teamReminders } from "../reminders/team-reminders.ts";
import { fakeMarketProvider } from "../testing/fake-market-provider.ts";
import { PM, ROSTER } from "../testing/ready-fund.ts";
import { inNewYork, setNewYorkClock } from "../testing/set-new-york-clock.ts";
import { getOrders } from "../trading/get-orders.ts";
import { getTradeLog } from "../trading/get-trade-log.ts";
import { BENCHMARK_SYMBOL } from "../trading-terms.ts";
import { loadDesk } from "../views/load-desk.ts";
import { listTeamSessions } from "./list-team-sessions.ts";
import { openTeamSession } from "./open-team-session.ts";

let db: TestDb;

afterEach(() => {
  vi.useRealTimers();
});

const start = (on: string) => {
  setNewYorkClock(on, "08:00");
  return openTeamSession(db, { roster: ROSTER });
};

const desk = () => loadDesk(db, { provider: fakeMarketProvider() });

const stored = async (id: string) =>
  (await db.select().from(orders).where(eq(orders.id, id)))[0];

describe("a fund that worked under the rule of one team session a day", () => {
  // The rows that the program of that rule wrote over three days, run on
  // its own code: a deposit, a buy that expired and its "not filled" lines,
  // proposals it dropped, a day it abandoned, a delivered reminder and a
  // fill. `nav` is its book's NAV on the fourth day. Shaped by hand on what
  // that program wrote, and counted in `nav`: the two `universe_updates`
  // rows, the inactive stock, and a buy of which 1 of 2 shares filled, which
  // that program stored as filled with the rest ended.
  const fixture = z
    .object({
      nav: z.number(),
      rows: z.record(z.string(), z.array(z.unknown())),
    })
    .parse(
      JSON.parse(
        readFileSync(
          new URL("testing/one-team-session-a-day.json", import.meta.url),
          "utf8",
        ),
      ),
    );
  const ids = (rows: readonly { id: string }[]) => rows.map((row) => row.id);

  it("reads the same after the migrations, keeps no not-filled line, shows no order twice as expired, and starts a session on the next day", async () => {
    const old = await createTestDb({
      before: {
        through: "0000_initial",
        seed: async (client) => {
          for (const [table, rows] of Object.entries(fixture.rows)) {
            await client.query(
              `insert into ${table} select * from json_populate_recordset(null::${table}, $1::json)`,
              [JSON.stringify(rows)],
            );
          }
        },
      },
    });
    db = old;
    try {
      expect(
        (await listTeamSessions(db)).map((teamSession) => [
          teamSession.key,
          teamSession.status,
        ]),
      ).toEqual([
        ["2026-06-01", "closed"],
        ["2026-06-02", "closed"],
        ["2026-06-03", "closed"],
      ]);

      const now = inNewYork("2026-06-04");
      const status = await getStatus(db, { agent: PM, now });
      expect(status.nav).toBe(fixture.nav);
      expect(status.cash).toBe(25_000 - (2 * 198 + 1) - (199 + 1));
      expect(
        status.positions.map((position) => [position.symbol, position.shares]),
      ).toEqual([["AAPL", 3]]);
      expect(status.orders).toEqual([]);

      const storedStatus = new Map(
        z
          .array(z.object({ id: z.string(), status: z.string() }))
          .parse(fixture.rows.orders)
          .map((order) => [order.id, order.status]),
      );
      const all = await getOrders(db, {}, { now });
      expect(new Map(all.map((order) => [order.id, order.status]))).toEqual(
        storedStatus,
      );
      const expired = await getOrders(db, { status: ["expired"] }, { now });
      expect(ids(expired)).toEqual(
        ids(all.filter((order) => order.status === "expired")),
      );
      const log = await getTradeLog(db, {}, { now, language: "en" });
      expect(
        log
          .filter((entry) => entry.orderId === expired[0]?.id)
          .map((entry) => entry.kind)
          .toSorted(),
      ).toEqual(["buy", "expired"]);
      expect(log.map((entry) => entry.kind).toSorted()).toEqual([
        "buy",
        "buy",
        "expired",
        "filled",
        "filled",
      ]);
      expect(
        (await db.select().from(instruments)).map((row) => row.symbol).sort(),
      ).toEqual(["AAPL", BENCHMARK_SYMBOL].sort());

      expect(
        (await teamReminders(db, { today: "2026-06-04", due: true })).map(
          (reminder) => reminder.body,
        ),
      ).toEqual(["Check the earnings date."]);

      // The order that program ended after a part fill stays ended when
      // the user edits or takes out that fill.
      const ended = "7e2c4f1a-5d3b-4c8e-9a61-2b7d0c9e4f10";
      const endedFill = "7e2c4f1a-5d3b-4c8e-9a61-2b7d0c9e4f11";
      await editFill(db, {
        fillId: endedFill,
        quantity: 1,
        price: 198.5,
        fee: 1,
        filledOn: "2026-06-03",
        now,
      });
      expect((await stored(ended)).status).toBe("filled");
      await removeFill(db, { fillId: endedFill, now });
      expect((await stored(ended)).status).toBe("filled");

      const opened = await start("2026-06-04");
      expect(opened).toMatchObject({
        resumed: false,
        teamSession: { date: "2026-06-04", key: "2026-06-04" },
      });
      expect((await desk()).latestTeamSession?.id).toBe(opened.teamSession.id);
    } finally {
      await old.close();
    }
  });
});
