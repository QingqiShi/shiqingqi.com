import { accountRepository } from "../db/repositories/account-repository.ts";
import {
  bankLinkRepository,
  type BankLinkRecord,
} from "../db/repositories/bank-link-repository.ts";
import {
  bankTransactionRepository,
  type BankTransactionRecord,
} from "../db/repositories/bank-transaction-repository.ts";
import { householdRepository } from "../db/repositories/household-repository.ts";
import { transactionRepository } from "../db/repositories/transaction-repository.ts";
import type { FinanceDb } from "../db/types.ts";
import { withHousehold } from "../db/with-household.ts";
import { addDays } from "../domain/dates/add-days.ts";
import { todayInTimeZone } from "../domain/dates/today-in-time-zone.ts";
import type { MatchLink } from "../reconciliation/reconciliation.ts";
import {
  runServerWrite,
  type ServerWriteContext,
} from "../sync/run-server-write.ts";
import { balanceCheck } from "./balance-check.ts";
import { byBankDate } from "./by-bank-date.ts";
import { isUsableBankTransaction } from "./is-usable-bank-transaction.ts";
import { BankError } from "./lunchflow/bank-error.ts";
import type {
  BankClient,
  BankErrorKind,
  ProviderBalance,
  ProviderTransaction,
} from "./lunchflow/types.ts";
import { matchBankTransactions } from "./match-bank-transactions.ts";
import type { BankLinkSyncSummary } from "./types.ts";

/** How far back the first sync of a link reads. */
const FIRST_SYNC_DAYS = 90;
/** How far before the day of the last bank data a later sync reads again, for late-posting rows. */
const SYNC_OVERLAP_DAYS = 10;
/**
 * When the bank returns fewer than this share of the stored rows of the
 * window, the answer is taken as incomplete and no row is flagged missing.
 */
const SHORT_ANSWER_SHARE = 0.5;

interface SyncBankLinksDependencies {
  db: FinanceDb;
  householdId: string;
  client: BankClient;
  now: Date;
  /** Links synced or tried after this time are left out, so a cron does not pull again what a manual sync just pulled. */
  skipSyncedAfter?: Date;
}

type Link = BankLinkRecord & MatchLink;

interface Fetched {
  from: string;
  rows: ProviderTransaction[];
  balance: ProviderBalance;
  /** The day Lunch Flow last got data from the bank, or null when it does not say. */
  refreshedOn: string | null;
}

/**
 * Flags stored rows the bank stopped returning, and takes back rows that
 * returned. A row is flagged only when the bank left it out of two answers
 * in a row and the answer is not short, so one bad answer flags nothing. A
 * returned row clears the Review that its flag set, when nothing else
 * changed the Transaction since.
 */
async function flagMissing(
  context: ServerWriteContext,
  link: Link,
  stored: readonly BankTransactionRecord[],
  fetched: Fetched,
  previousAnswerAt: number,
) {
  const returned = new Set(fetched.rows.map((row) => row.id));
  const window = stored.filter(
    (row) =>
      row.date >= fetched.from &&
      (row.state === "new" || row.state === "matched"),
  );
  const returnedInWindow = window.filter((row) =>
    returned.has(row.providerTxId),
  ).length;
  const gone =
    returnedInWindow < window.length * SHORT_ANSWER_SHARE
      ? []
      : window.filter(
          (row) =>
            !returned.has(row.providerTxId) &&
            row.lastSeenAt.getTime() < previousAnswerAt,
        );
  await bankTransactionRepository.setState(
    context.scope,
    gone.map((row) => row.id),
    "missing",
  );
  for (const row of gone) {
    if (row.transactionId === null) continue;
    const transaction = await transactionRepository.findById(
      context.scope,
      row.transactionId,
    );
    if (transaction && !transaction.deletedAt && !transaction.needsReview) {
      await transactionRepository.patch(context.scope, transaction.id, {
        needsReview: true,
      });
      context.markWritten();
    }
  }

  const back = stored.filter(
    (row) => row.state === "missing" && returned.has(row.providerTxId),
  );
  for (const row of back) {
    if (row.transactionId === null) continue;
    const transaction = await transactionRepository.findById(
      context.scope,
      row.transactionId,
    );
    if (transaction?.needsReview && transaction.version === row.version) {
      await transactionRepository.patch(context.scope, transaction.id, {
        needsReview: false,
      });
      context.markWritten();
    }
  }
  await bankTransactionRepository.setState(
    context.scope,
    back.filter((row) => row.transactionId !== null).map((row) => row.id),
    "matched",
  );
  await bankTransactionRepository.setState(
    context.scope,
    back.filter((row) => row.transactionId === null).map((row) => row.id),
    "new",
  );

  const unusable = stored.filter(
    (row) =>
      row.state === "new" &&
      returned.has(row.providerTxId) &&
      !isUsableBankTransaction(row, link),
  );
  await bankTransactionRepository.setState(
    context.scope,
    unusable.map((row) => row.id),
    "ignored",
  );
  return gone.length;
}

async function writeLink(
  context: ServerWriteContext,
  link: Link,
  fetched: Fetched,
  now: Date,
): Promise<Omit<BankLinkSyncSummary, "linkId" | "accountId" | "error">> {
  const { scope, today } = context;
  const account = await accountRepository.findById(scope, link.accountId);
  if (!account || account.deletedAt) {
    throw new Error("The linked account is gone");
  }

  const previousAnswerAt = (
    await bankTransactionRepository.listForLink(scope, link.id)
  ).reduce((latest, row) => Math.max(latest, row.lastSeenAt.getTime()), 0);
  await bankTransactionRepository.upsert(scope, link.id, fetched.rows, now);
  const stored = await bankTransactionRepository.listForLink(scope, link.id);
  const missing = await flagMissing(
    context,
    link,
    stored,
    fetched,
    previousAnswerAt,
  );

  const open = byBankDate(
    (await bankTransactionRepository.listForLink(scope, link.id)).filter(
      (row) => row.state === "new" && isUsableBankTransaction(row, link),
    ),
  );
  const { linked, confirmed } = await matchBankTransactions(
    context,
    link,
    open,
  );
  const noLaterThanToday = (day: string) => (day > today ? today : day);
  const waitingByLink = await balanceCheck.refresh(context, {
    linkId: link.id,
    fetchedAt: now,
    on: noLaterThanToday(fetched.refreshedOn ?? today),
    balance: fetched.balance,
  });
  const newestRowOn = stored.at(-1)?.date ?? null;
  const bankDataOn = fetched.refreshedOn ?? newestRowOn;
  await bankLinkRepository.patch(scope, link.id, {
    lastSyncedOn: bankDataOn === null ? null : noLaterThanToday(bankDataOn),
    lastSyncAt: now,
    lastError: null,
    status: "active",
  });
  context.markWritten();
  return {
    waiting: waitingByLink.get(link.id) ?? 0,
    linked,
    confirmed,
    missing,
  };
}

async function recordError(
  dependencies: SyncBankLinksDependencies,
  link: Link,
  kind: BankErrorKind | "failed",
) {
  await runServerWrite(
    dependencies.db,
    dependencies.householdId,
    dependencies.now,
    async (context) => {
      await bankLinkRepository.patch(context.scope, link.id, {
        lastError: kind,
        lastSyncAt: dependencies.now,
        status:
          kind === "reconnect" || kind === "auth" || kind === "not_found"
            ? "reconnect"
            : link.status,
      });
      context.markWritten();
    },
  );
}

async function syncLink(
  dependencies: SyncBankLinksDependencies,
  link: Link,
  today: string,
  refreshedOnByAccount: Promise<ReadonlyMap<string, string>>,
): Promise<BankLinkSyncSummary> {
  const refreshedOn =
    (await refreshedOnByAccount).get(link.providerAccountId) ?? null;
  const from = link.lastSyncedOn
    ? addDays(link.lastSyncedOn, -SYNC_OVERLAP_DAYS)
    : addDays(today, -FIRST_SYNC_DAYS);
  const [rows, balance] = await Promise.allSettled([
    dependencies.client.listTransactions(link.providerAccountId, { from }),
    dependencies.client.getBalance(link.providerAccountId),
  ]);
  if (rows.status === "rejected") throw rows.reason;
  if (balance.status === "rejected") throw balance.reason;
  const fetched: Fetched = {
    from,
    rows: rows.value,
    balance: balance.value,
    refreshedOn,
  };
  const { result } = await runServerWrite(
    dependencies.db,
    dependencies.householdId,
    dependencies.now,
    (context) => writeLink(context, link, fetched, dependencies.now),
  );
  return { linkId: link.id, accountId: link.accountId, error: null, ...result };
}

/** The day Lunch Flow last got data from the bank, for each provider account that has one. */
async function readRefreshedOn(client: BankClient, timeZone: string) {
  const accounts = await client.listAccounts();
  return new Map(
    accounts.flatMap(({ id, lastRefreshedAt }) =>
      lastRefreshedAt === null
        ? []
        : [[id, todayInTimeZone(timeZone, lastRefreshedAt)] as const],
    ),
  );
}

/**
 * Syncs every live Bank link of a Household (design §7.3): reads the bank
 * rows since the day of the last bank data less ten days (the first time, the
 * last 90 days), stores them, flags rows the bank no longer returns, matches new
 * rows to Transactions already in the ledger, and stores the bank balance
 * for the balance check. A row without a match stays `new` for
 * `processBankTransactions` to label. A failing link records its error and the
 * others go on. While a bank is down, Lunch Flow answers with the rows it
 * already had and no error, so a sync without an error does not move the day
 * of the last bank data, and the balance keeps that day too. Running it again with the same bank data changes no
 * Transaction.
 */
export async function syncBankLinks(
  dependencies: SyncBankLinksDependencies,
): Promise<BankLinkSyncSummary[]> {
  const { db, householdId } = dependencies;
  const { household, links } = await withHousehold(
    db,
    householdId,
    async (scope) => {
      const inTransitIds = await accountRepository.listSystemIds(scope);
      return {
        household: await householdRepository.find(scope),
        links: (await bankLinkRepository.listLive(scope)).map((link) => ({
          ...link,
          inTransitAccountId: inTransitIds.get(link.currency) ?? null,
        })),
      };
    },
  );
  if (!household) throw new Error("Household not found");
  const today = todayInTimeZone(household.timezone, dependencies.now);
  const results: BankLinkSyncSummary[] = [];
  const skipAfter = dependencies.skipSyncedAfter?.getTime();
  const due = links.filter(
    (link) =>
      skipAfter === undefined ||
      link.lastSyncAt === null ||
      link.lastSyncAt.getTime() <= skipAfter,
  );
  if (due.length === 0) return results;
  const refreshedOnByAccount = readRefreshedOn(
    dependencies.client,
    household.timezone,
  );
  for (const link of due) {
    try {
      results.push(
        await syncLink(dependencies, link, today, refreshedOnByAccount),
      );
    } catch (error) {
      const kind = error instanceof BankError ? error.kind : "failed";
      if (kind === "failed") console.error("Bank sync failed", error);
      await recordError(dependencies, link, kind);
      results.push({
        linkId: link.id,
        accountId: link.accountId,
        error: kind,
        waiting: 0,
        linked: 0,
        confirmed: 0,
        missing: 0,
      });
    }
  }
  return results;
}
