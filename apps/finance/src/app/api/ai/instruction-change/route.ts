import { getInstructionChangeModel } from "#src/finance/ai/get-finance-model.ts";
import { makeInstructionChangeHandler } from "#src/finance/ai/make-instruction-change-handler.ts";
import { getFinanceSession } from "#src/finance/auth/get-finance-session.ts";
import { getFinanceDb } from "#src/finance/db/get-finance-db.ts";
import { isFinanceConfigured } from "#src/finance/db/is-finance-configured.ts";
import { limitFinanceRequest } from "#src/finance/http/limit-finance-request.ts";

export const POST = makeInstructionChangeHandler({
  isConfigured: isFinanceConfigured,
  getDb: getFinanceDb,
  getSession: getFinanceSession,
  getModel: getInstructionChangeModel,
  limitRequest: limitFinanceRequest,
  onModelError: (error) => {
    console.error("Finance instruction change failed", error);
  },
});
