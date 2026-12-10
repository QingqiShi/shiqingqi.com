import { getFinanceDb } from "#src/finance/db/get-finance-db.ts";
import { isFinanceConfigured } from "#src/finance/db/is-finance-configured.ts";
import { makeMaterialiseCronHandler } from "#src/finance/recurring-rules/make-materialise-cron-handler.ts";

export const GET = makeMaterialiseCronHandler({
  isConfigured: isFinanceConfigured,
  getDb: getFinanceDb,
  now: () => new Date(),
});
