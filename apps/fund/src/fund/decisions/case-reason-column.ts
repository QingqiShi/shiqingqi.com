import { sql } from "drizzle-orm";
import { investmentCases } from "./decisions-schema.ts";

const { passReason, watchReason, whyWrong, marketBelieves } = investmentCases;

/** `caseReasonText` of a row, in SQL. Only a case that passes has a `passReason`, and only one that watches a `watchReason`. */
export const caseReasonColumn = sql<
  string | null
>`coalesce(${passReason}, ${watchReason}, ${whyWrong}, ${marketBelieves})`;
