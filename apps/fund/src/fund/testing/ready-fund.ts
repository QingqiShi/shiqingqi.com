import type { FundDb } from "#src/db/types.ts";
import type { RosterAgent } from "../agents/upsert-roster.ts";
import { MADE_UP_DEPOSIT, putStartingDeposit } from "./put-starting-deposit.ts";
import { seed } from "./seed.ts";

/** A Monday. The fixture's closes are of the Friday before it. */
export const FIRST_DAY = "2026-06-01";
export const FRIDAY_BEFORE = "2026-05-29";

export const PM = { id: "pm", role: "pm", name: "PM" };
export const RISK = { id: "risk", role: "risk", name: "Risk" };
export const TECH = {
  id: "analyst-tech",
  role: "analyst",
  name: "Tech analyst",
};
export const MEDIA = {
  id: "analyst-media",
  role: "analyst",
  name: "Media analyst",
};
export const HEALTH = {
  id: "analyst-health",
  role: "analyst",
  name: "Health analyst",
};

export const ROSTER: RosterAgent[] = [PM, RISK, TECH, MEDIA, HEALTH];

/**
 * Seeds the instruments, an AAPL close of $200 on the Friday before
 * `FIRST_DAY`, and a starting deposit of $25,000 (20,000 GBP at 1.25) on
 * `FIRST_DAY`, as the user would put it in before the first session. The
 * deposit buys benchmark shares at a made-up price of 5,000.
 */
export async function readyFund(db: FundDb): Promise<void> {
  await seed.instruments(db);
  await seed.closes(db, "AAPL", [[FRIDAY_BEFORE, 200]]);
  await putStartingDeposit(db, {
    date: FIRST_DAY,
    ...MADE_UP_DEPOSIT,
    benchmark: { price: 5000, pricedAt: new Date(`${FIRST_DAY}T12:00:00Z`) },
  });
}
