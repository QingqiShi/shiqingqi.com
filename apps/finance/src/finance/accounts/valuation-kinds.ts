import type { AccountKind } from "../domain/accounts/side-of-kind.ts";

/** Account kinds whose balance changes through Valuations, not Entries. "Update balances" lists these. */
export const VALUATION_KINDS: ReadonlySet<AccountKind> = new Set([
  "investment",
  "property",
  "loan",
  "receivable",
]);
