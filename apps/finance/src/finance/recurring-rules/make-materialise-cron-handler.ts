import {
  makeHouseholdCronHandler,
  type HouseholdCronDependencies,
} from "../http/make-household-cron-handler.ts";
import { materialiseRecurringRules } from "./materialise-recurring-rules.ts";

/** The daily cron: materialises the Recurring rules of every Household. */
export function makeMaterialiseCronHandler(
  dependencies: HouseholdCronDependencies,
) {
  return makeHouseholdCronHandler(dependencies, {
    start: (householdIds) => ({ households: householdIds.length, written: 0 }),
    runHousehold: async (db, householdId, now, totals) => {
      totals.written += (
        await materialiseRecurringRules(db, householdId, now)
      ).written;
    },
  });
}
