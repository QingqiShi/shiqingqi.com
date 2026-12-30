import { decisionsSchema } from "#src/fund/decisions/decisions-schema.ts";
import { investorNotesSchema } from "#src/fund/desk/investor-notes-schema.ts";
import { fundSchema } from "#src/fund/fund-schema.ts";
import { runnerRequestsSchema } from "#src/fund/runner/runner-requests-schema.ts";
import { teamExpensesSchema } from "#src/fund/team-expenses/team-expenses-schema.ts";
import { plannedStartsSchema } from "#src/fund/team-start/planned-starts-schema.ts";
import { startReportsSchema } from "#src/fund/team-start/start-reports-schema.ts";
import { startRequestsSchema } from "#src/fund/team-start/start-requests-schema.ts";
import { translationsSchema } from "#src/translation/translations-schema.ts";
import { authSchema } from "./auth-schema.ts";

export * from "#src/fund/fund-schema.ts";
export * from "./auth-schema.ts";

export const schema = {
  ...authSchema,
  ...fundSchema,
  ...decisionsSchema,
  ...investorNotesSchema,
  ...plannedStartsSchema,
  ...runnerRequestsSchema,
  ...startReportsSchema,
  ...startRequestsSchema,
  ...teamExpensesSchema,
  ...translationsSchema,
};
