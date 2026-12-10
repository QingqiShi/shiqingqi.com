import { t } from "@tuja/i18n";
import { useToast } from "@tuja/ui/components/toast-provider";
import { useEffect, useState } from "react";
import {
  balanceCheckOf,
  entriesBehindDifference,
  ledgerBalanceAt,
  type BalanceCheck,
} from "../bank/balance-check-of.ts";
import { bankApiClient } from "../bank/bank-api-client.ts";
import { useFinanceRuntime } from "../replica/use-finance-runtime.ts";
import { useReplica } from "../replica/use-replica.ts";
import { selectBalanceSeriesByAccount } from "../store/select-balance-series-by-account.ts";
import type {
  BankLinkRow,
  EntryRow,
  TransactionRow,
} from "../sync/row-schemas.ts";

interface UnmatchedRow {
  entry: EntryRow;
  transaction: TransactionRow;
}

export interface BalanceCheckView {
  check: BalanceCheck;
  /** The Entries behind the difference that no bank transaction backs, oldest first. Only Entries whose amount has the sign of our excess are included. Null while the server reads them. */
  unmatched: UnmatchedRow[] | null;
  /** The part of our excess over the bank that the unmatched Entries do not explain. */
  unexplainedMinor: number;
  /** Keeps a Transaction that the bank left out, with an Undo on the toast. */
  keep: (transactionId: string) => Promise<void>;
}

/**
 * The ids of the Entries behind a Bank link's balance difference, read from
 * the server, which holds the bank transactions. It reads them again when
 * `readKey` changes, after the server has received every local mutation. It
 * reads nothing while `readKey` is null.
 */
function useUnmatchedIds(
  linkId: string,
  readKey: string | null,
): readonly string[] | null {
  const [result, setResult] = useState<{
    key: string;
    /** Null when the read failed. */
    ids: readonly string[] | null;
  } | null>(null);
  const outboxEmpty = useReplica((snapshot) => snapshot.outboxCount === 0);
  const key = readKey === null ? null : `${linkId}:${readKey}`;

  useEffect(() => {
    if (key === null || result?.key === key) return;
    // Wait for the push. A read before the push of an Undo does not include the restored Entry.
    if (result !== null && !outboxEmpty) return;
    const controller = new AbortController();
    const settle = (ids: readonly string[] | null) => {
      if (!controller.signal.aborted) setResult({ key, ids });
    };
    bankApiClient.listUnmatchedEntries(linkId, controller.signal).then(
      ({ entryIds }) => {
        settle(entryIds);
      },
      () => {
        settle(null);
      },
    );
    return () => {
      controller.abort();
    };
  }, [linkId, key, outboxEmpty, result]);

  // Keep the last list while the next read runs, so the rows do not blink.
  if (key === null) return null;
  return result?.ids ?? null;
}

/** Whether an Entry from the server's list is still behind the difference. The server read the list before the latest local change, and an Entry that has left the account's posted Ledger since no longer counts. */
function isUnmatchedStill(
  entry: EntryRow,
  transaction: TransactionRow,
  accountId: string,
) {
  return (
    entry.deletedAt === null &&
    entry.accountId === accountId &&
    transaction.deletedAt === null &&
    transaction.status === "posted"
  );
}

/**
 * Keeps a Transaction that the bank left out, with an Undo on the toast.
 * `setKept` marks it at once, and unmarks it when the keep fails or is
 * undone.
 */
function useKeepTransaction(
  linkId: string,
  setKept: (transactionId: string, kept: boolean) => void,
) {
  const showToast = useToast();
  const { runtime } = useFinanceRuntime();
  const keptLabel = t({ en: "Kept", zh: "已保留" });
  const undoLabel = t({ en: "Undo", zh: "撤销" });
  const failedLabel = t({
    en: "Couldn't save. Try again.",
    zh: "保存失败，请重试。",
  });

  const unkeep = async (transactionId: string) => {
    try {
      await bankApiClient.unkeepTransaction(linkId, transactionId);
      await runtime.loop.sync();
      setKept(transactionId, false);
    } catch {
      showToast({ message: failedLabel });
    }
  };

  return async (transactionId: string) => {
    setKept(transactionId, true);
    try {
      await bankApiClient.keepTransaction(linkId, transactionId);
    } catch {
      setKept(transactionId, false);
      showToast({ message: failedLabel });
      return;
    }
    showToast({
      message: keptLabel,
      action: {
        label: undoLabel,
        onAction: () => void unkeep(transactionId),
      },
    });
    await runtime.loop.sync();
  };
}

/**
 * The balance check of a Bank link from the Replica's current data: the
 * bank's balance against ours, and the Entries no bank transaction backs. Our
 * balance comes from the Replica, so the check disappears once a Member
 * deletes a duplicate.
 * Null when the balances agree, while bank transactions wait, when the bank gave
 * no balance, or in the demo, which cannot keep a Transaction.
 */
export function useBalanceCheck(link: BankLinkRow): BalanceCheckView | null {
  const oursMinor = useReplica((snapshot) =>
    link.bankBalanceOn === null
      ? 0
      : ledgerBalanceAt(
          selectBalanceSeriesByAccount(snapshot).get(link.accountId),
          link.bankBalanceOn,
        ),
  );
  const check = balanceCheckOf(link, () => oursMinor);
  const entryRows = useReplica((snapshot) => snapshot.tables.entries);
  const transactionRows = useReplica(
    (snapshot) => snapshot.tables.transactions,
  );
  const unmatchedIds = useUnmatchedIds(
    link.id,
    check === null
      ? null
      : `${String(link.version)}:${String(check.ourExcessMinor)}`,
  );
  const { readOnly } = useFinanceRuntime();
  const [keptIds, setKeptIds] = useState<ReadonlySet<string>>(() => new Set());
  const keep = useKeepTransaction(link.id, (transactionId, kept) => {
    setKeptIds((current) => {
      const next = new Set(current);
      if (kept) next.add(transactionId);
      else next.delete(transactionId);
      return next;
    });
  });

  if (check === null || readOnly) return null;
  const unmatched =
    unmatchedIds?.flatMap((id) => {
      const entry = entryRows.get(id);
      const transaction = entry && transactionRows.get(entry.transactionId);
      return entry &&
        transaction &&
        !keptIds.has(transaction.id) &&
        isUnmatchedStill(entry, transaction, link.accountId)
        ? [{ entry, transaction }]
        : [];
    }) ?? null;
  const { behind, unexplainedMinor } = entriesBehindDifference(
    check.ourExcessMinor,
    unmatched ?? [],
    (row) => row.entry.amountMinor,
  );
  return {
    check,
    unmatched: unmatched === null ? null : behind,
    unexplainedMinor,
    keep,
  };
}
