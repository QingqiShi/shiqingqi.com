import type { FundDb } from "#src/db/types.ts";
import { FX_SYMBOL } from "../guardrails.ts";
import type { RosterSeat } from "../seats/upsert-roster.ts";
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

export const ROSTER: RosterSeat[] = [PM, RISK, TECH, MEDIA, HEALTH];

/** The instruments, a GBPUSD rate of 1.25 and an AAPL close of $200, both on the Friday before `FIRST_DAY`. */
export async function readyFund(db: FundDb): Promise<void> {
  await seed.instruments(db);
  await seed.closes(db, FX_SYMBOL, [[FRIDAY_BEFORE, 1.25]]);
  await seed.closes(db, "AAPL", [[FRIDAY_BEFORE, 200]]);
}
