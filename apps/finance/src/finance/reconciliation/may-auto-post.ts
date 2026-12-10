import type { RecurringRuleTemplate } from "../recurring-rules/recurring-rule-template-schema.ts";

/**
 * Whether a Recurring rule with these template Entries may post automatically.
 * It may not when one of its accounts has a live Bank link: Bank sync imports
 * the real Transactions of that account, so the Recurring rule makes Expected
 * Transactions instead, to be confirmed against the bank transactions.
 */
export function mayAutoPost(
  entries: readonly Pick<
    RecurringRuleTemplate["entries"][number],
    "accountId"
  >[],
  hasBankLink: (accountId: string) => boolean,
) {
  return !entries.some(({ accountId }) => hasBankLink(accountId));
}
