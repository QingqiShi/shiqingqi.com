import { z } from "zod";
import type { ServerClient } from "./server-client.ts";

const indexSchema = z.object({
  status: z
    .object({
      nav: z.number(),
      navAsOfClose: z.string().nullable(),
      positions: z.array(z.unknown()),
      unconfirmedSplits: z.array(z.unknown()),
      orders: z.array(z.object({ status: z.string() })),
      notesFromTheTradingDeskSincePreviousSession: z.number(),
      // A server deployed before the investor's notes gives no such count.
      notesFromTheInvestorSincePreviousSession: z.number().default(0),
    })
    .and(
      z.union([
        z.object({
          netValue: z.number(),
          teamExpenses: z.object({ total: z.number() }),
          returnSinceStartPct: z.number().nullable(),
          sp500ReturnSinceStartPct: z.number().nullable(),
        }),
        // A server deployed before the team's expenses gives no net value.
        z.object({ netValue: z.undefined().optional() }),
      ]),
    ),
  reminders: z.object({ reminders: z.array(z.unknown()) }),
});

/** The counts in the portfolio manager's first message, taken from the answers of its own tools. */
export interface SessionIndex {
  at: Date;
  nav: number;
  navAsOfClose: string | null;
  /** The team's expenses to date, the NAV less them, and the returns since the start in percent; undefined from an older server. */
  net?: {
    teamExpenses: number;
    value: number;
    returnPct: number | null;
    sp500ReturnPct: number | null;
  };
  holdings: number;
  openOrders: number;
  waitingOrders: number;
  dueReminders: number;
  unconfirmedSplits: number;
  deskNotes: number;
  investorNotes: number;
}

/** Reads the index from the current answers of the portfolio manager's `get_status` and `get_reminders`. */
export async function loadIndex(
  server: ServerClient,
  pmId: string,
): Promise<SessionIndex> {
  const at = server.now();
  const { status, reminders } = indexSchema.parse({
    status: await server.must("get_status", {}, pmId),
    reminders: await server.must("get_reminders", { due: true }, pmId),
  });
  const count = (state: string) =>
    status.orders.filter((order) => order.status === state).length;
  return {
    at,
    nav: status.nav,
    navAsOfClose: status.navAsOfClose,
    net:
      status.netValue === undefined
        ? undefined
        : {
            teamExpenses: status.teamExpenses.total,
            value: status.netValue,
            returnPct: status.returnSinceStartPct,
            sp500ReturnPct: status.sp500ReturnSinceStartPct,
          },
    holdings: status.positions.length,
    openOrders: count("open"),
    waitingOrders: count("proposed"),
    dueReminders: reminders.reminders.length,
    unconfirmedSplits: status.unconfirmedSplits.length,
    deskNotes: status.notesFromTheTradingDeskSincePreviousSession,
    investorNotes: status.notesFromTheInvestorSincePreviousSession,
  };
}
