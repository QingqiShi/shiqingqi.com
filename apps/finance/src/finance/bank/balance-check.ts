import { bankKeptTransactionRepository } from "../db/repositories/bank-kept-transaction-repository.ts";
import {
  bankLinkRepository,
  type BankLinkPatch,
} from "../db/repositories/bank-link-repository.ts";
import { bankTransactionRepository } from "../db/repositories/bank-transaction-repository.ts";
import type { RepositoryScope } from "../db/repositories/types.ts";
import { valuationRepository } from "../db/repositories/valuation-repository.ts";
import type { ServerWriteContext } from "../sync/run-server-write.ts";
import { isUsableBankTransaction } from "./is-usable-bank-transaction.ts";
import type { ProviderBalance } from "./lunchflow/types.ts";
import { toEntryAmount } from "./to-entry-amount.ts";

/** A posted Entry behind a balance check's difference that no bank transaction backs. */
interface UnmatchedEntry {
  id: string;
  transactionId: string;
  date: string;
}

/** A Bank link that is gone, or a Transaction that is not unmatched on the link. */
export class BalanceCheckNotFoundError extends Error {}

interface FetchedBankBalance {
  linkId: string;
  fetchedAt: Date;
  /** The day the balance is for: the last day the provider reached the bank. */
  on: string;
  balance: ProviderBalance;
}

interface BackingRow {
  date: string;
  state: "new" | "matched" | "missing" | "ignored";
  transactionId: string | null;
}

/**
 * Marks each live link that has usable `new` bank transactions waiting for the AI
 * step, because its ledger is incomplete until they are written, and returns how
 * many wait on each link. Given a `fetched` bank balance, it handles only that
 * link and also stores the balance on it: with the link's sign, dated `on`, and
 * added to the balance history. The stored balance is null when the bank answers
 * in another currency. A link is written only when something changed.
 */
async function refresh(
  context: ServerWriteContext,
  fetched?: FetchedBankBalance,
): Promise<ReadonlyMap<string, number>> {
  const { scope } = context;
  const links = (await bankLinkRepository.listLive(scope)).filter(
    (link) => !fetched || link.id === fetched.linkId,
  );
  const open = await bankTransactionRepository.listOpen(
    scope,
    links.map((link) => link.id),
  );
  const waitingByLink = new Map<string, number>();
  for (const link of links) {
    const waiting = open.filter(
      (row) => row.linkId === link.id && isUsableBankTransaction(row, link),
    ).length;
    waitingByLink.set(link.id, waiting);

    const fields: BankLinkPatch = {};
    const isWaiting = waiting > 0;
    if (isWaiting !== link.bankTransactionsWaiting)
      fields.bankTransactionsWaiting = isWaiting;
    if (fetched) {
      const { balance } = fetched;
      await bankLinkRepository.recordBalance(scope, {
        linkId: link.id,
        fetchedAt: fetched.fetchedAt,
        amountMinor: balance.amountMinor,
        currency: balance.currency,
      });
      const bankBalanceMinor =
        balance.currency === link.currency
          ? toEntryAmount(balance.amountMinor, link)
          : null;
      if (bankBalanceMinor !== link.bankBalanceMinor) {
        fields.bankBalanceMinor = bankBalanceMinor;
      }
      if (link.bankBalanceOn !== fetched.on) fields.bankBalanceOn = fetched.on;
    }
    if (Object.keys(fields).length === 0) continue;
    await bankLinkRepository.patch(scope, link.id, fields);
    context.markWritten();
  }
  return waitingByLink;
}

/**
 * Of `entries`, those dated within the link's bank history that no matched bank
 * transaction of the link backs and no Member kept. Each is a payment the bank
 * has not posted yet, a duplicate, or a real payment the bank left out. Oldest
 * first: the bank has had longest to post an old one, so it is more likely a
 * duplicate.
 */
function selectUnmatchedEntries(
  entries: readonly UnmatchedEntry[],
  bankTransactions: readonly BackingRow[],
  keptTransactionIds: readonly string[],
): UnmatchedEntry[] {
  if (bankTransactions.length === 0) return [];
  const historyFrom = bankTransactions.reduce(
    (earliest, row) => (row.date < earliest ? row.date : earliest),
    bankTransactions[0].date,
  );
  const backed = new Set([
    ...keptTransactionIds,
    ...bankTransactions.flatMap((row) =>
      row.state === "matched" && row.transactionId !== null
        ? [row.transactionId]
        : [],
    ),
  ]);
  return entries
    .filter(
      (entry) => entry.date >= historyFrom && !backed.has(entry.transactionId),
    )
    .sort((a, b) => a.date.localeCompare(b.date));
}

async function findLiveLink(scope: RepositoryScope, linkId: string) {
  const link = await bankLinkRepository.findById(scope, linkId);
  if (!link || link.deletedAt) {
    throw new BalanceCheckNotFoundError("The Bank link is gone");
  }
  return link;
}

/**
 * The Entries behind the link's balance difference, oldest first. These are the
 * posted Entries dated after the latest Valuation on or before the bank balance's
 * day, and up to that day, that no matched bank transaction backs and no Member kept.
 */
async function unmatchedEntries(
  scope: RepositoryScope,
  linkId: string,
): Promise<UnmatchedEntry[]> {
  const link = await findLiveLink(scope, linkId);
  if (link.bankBalanceOn === null) return [];
  const latest = await valuationRepository.latestOnOrBefore(
    scope,
    link.accountId,
    link.bankBalanceOn,
  );
  return selectUnmatchedEntries(
    await valuationRepository.postedEntriesAfter(
      scope,
      link.accountId,
      latest?.on ?? null,
      link.bankBalanceOn,
    ),
    await bankTransactionRepository.listBacking(scope, link.id),
    await bankKeptTransactionRepository.listIds(scope, link.id),
  );
}

/**
 * A Member keeps an unmatched Transaction, a real payment the bank left out,
 * so the balance check stops listing it. The link takes a new version, so
 * every client reads the list again.
 */
async function keep(
  context: ServerWriteContext,
  linkId: string,
  transactionId: string,
) {
  const unmatched = await unmatchedEntries(context.scope, linkId);
  if (!unmatched.some((entry) => entry.transactionId === transactionId)) {
    throw new BalanceCheckNotFoundError("The Transaction is not unmatched");
  }
  await bankKeptTransactionRepository.keep(
    context.scope,
    linkId,
    transactionId,
  );
  await bankLinkRepository.patch(context.scope, linkId, {});
  context.markWritten();
}

/** Undoes `keep`. */
async function unkeep(
  context: ServerWriteContext,
  linkId: string,
  transactionId: string,
) {
  await findLiveLink(context.scope, linkId);
  await bankKeptTransactionRepository.unkeep(
    context.scope,
    linkId,
    transactionId,
  );
  await bankLinkRepository.patch(context.scope, linkId, {});
  context.markWritten();
}

/**
 * The server side of the balance check: the bank balance and whether bank
 * rows wait on each Bank link, and the Entries behind a difference. The
 * client compares the balances itself, from the Replica.
 */
export const balanceCheck = { refresh, unmatchedEntries, keep, unkeep };
