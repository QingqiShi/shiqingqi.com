import { z } from "zod";
import type { PlatformClient } from "./platform-client.ts";

const indexSchema = z.object({
  status: z.object({
    nav: z.number(),
    navAsOfClose: z.string().nullable(),
    positions: z.array(z.unknown()),
    unconfirmedSplits: z.array(z.unknown()),
    orders: z.array(z.object({ status: z.string() })),
    notesFromTheTradingDeskSincePreviousSession: z.number(),
    // A platform deployed before the investor's notes gives no such count.
    notesFromTheInvestorSincePreviousSession: z.number().default(0),
  }),
  reminders: z.object({ reminders: z.array(z.unknown()) }),
});

/** The counts that the portfolio manager's first message gives, from what its own tools answer. */
export interface SessionIndex {
  at: Date;
  nav: number;
  navAsOfClose: string | null;
  holdings: number;
  openOrders: number;
  waitingOrders: number;
  dueReminders: number;
  unconfirmedSplits: number;
  deskNotes: number;
  investorNotes: number;
}

/** Reads the index as the portfolio manager's `get_status` and `get_reminders` answer now. */
export async function loadIndex(
  platform: PlatformClient,
  pmId: string,
): Promise<SessionIndex> {
  const at = platform.now();
  const { status, reminders } = indexSchema.parse({
    status: await platform.must("get_status", {}, pmId),
    reminders: await platform.must("get_reminders", { due: true }, pmId),
  });
  const count = (state: string) =>
    status.orders.filter((order) => order.status === state).length;
  return {
    at,
    nav: status.nav,
    navAsOfClose: status.navAsOfClose,
    holdings: status.positions.length,
    openOrders: count("open"),
    waitingOrders: count("proposed"),
    dueReminders: reminders.reminders.length,
    unconfirmedSplits: status.unconfirmedSplits.length,
    deskNotes: status.notesFromTheTradingDeskSincePreviousSession,
    investorNotes: status.notesFromTheInvestorSincePreviousSession,
  };
}
