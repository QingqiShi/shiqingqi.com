import { invalid } from "../mutations/invalid.ts";

export interface TransactionShape {
  id?: string;
  kind: "expense" | "income" | "transfer";
  categoryId: string | null;
  payeeId: string | null;
  memberId: string | null;
  refundOfId?: string | null;
  recurringRuleId?: string | null;
  entries: readonly { accountId: string; amountMinor: number }[];
  tagIds: readonly string[];
}

/**
 * Checks the rules of a Transaction that need no other row: it has an Entry;
 * a transfer moves money between two different accounts and has no Category;
 * an expense or income has a Category; it does not refund itself. The server
 * and the Replica both run this check.
 */
export function checkTransactionShape(transaction: TransactionShape) {
  if (transaction.entries.length === 0) invalid("A transaction needs an entry");
  if (transaction.kind === "transfer") {
    if (transaction.entries.length !== 2) {
      invalid("A transfer needs exactly two entries");
    }
    if (transaction.entries[0].accountId === transaction.entries[1].accountId) {
      invalid("A transfer needs two different accounts");
    }
    if (transaction.categoryId !== null) {
      invalid("A transfer has no category");
    }
  } else if (transaction.categoryId === null) {
    invalid(`An ${transaction.kind} needs a category`);
  }
  if (transaction.refundOfId && transaction.refundOfId === transaction.id) {
    invalid("A transaction cannot refund itself");
  }
}
