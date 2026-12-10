import type { RecurringRuleTemplate } from "../recurring-rules/recurring-rule-template-schema.ts";

/**
 * Whether a Recurring rule with these template Entries may post automatically. Bank
 * sync imports the real Transactions of an account with a live Bank link, so
 * a Recurring rule on one makes Expected Transactions for the bank transactions to confirm.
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
