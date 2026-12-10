import type { LocalMutationInput } from "../replica/create-replica-store.ts";
import type { EntryRow, TransactionRow } from "../sync/row-schemas.ts";

interface UnconfirmInput {
  /** The Expected Transaction as it was before the confirm. */
  transaction: TransactionRow;
  entries: readonly Pick<EntryRow, "accountId" | "amountMinor">[];
  tagIds: readonly string[];
  createId: () => string;
}

/**
 * The Undo of a confirm. No mutation sets a Transaction back to Expected, so
 * Undo deletes the confirmed row and adds the Expected Transaction again
 * under a new id. The deleted row keeps the occurrence's id, so the
 * Recurring rule does not make the occurrence again.
 */
export function unconfirmMutations({
  transaction,
  entries,
  tagIds,
  createId,
}: UnconfirmInput): LocalMutationInput[] {
  return [
    { name: "deleteTransaction", args: { id: transaction.id } },
    {
      name: "createTransaction",
      args: {
        id: createId(),
        kind: transaction.kind,
        status: "expected",
        date: transaction.date,
        categoryId: transaction.categoryId,
        payeeId: transaction.payeeId,
        memberId: transaction.memberId,
        recurringRuleId: transaction.recurringRuleId,
        refundOfId: transaction.refundOfId,
        note: transaction.note,
        needsReview: transaction.needsReview,
        entries: entries.map((entry) => ({
          id: createId(),
          accountId: entry.accountId,
          amountMinor: entry.amountMinor,
        })),
        tagIds: [...tagIds],
      },
    },
  ];
}
