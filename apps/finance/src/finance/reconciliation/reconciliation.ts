import {
  and,
  eq,
  exists,
  gte,
  inArray,
  isNull,
  lte,
  notExists,
  or,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { toEntryAmount } from "../bank/to-entry-amount.ts";
import type { RepositoryScope, WriteScope } from "../db/repositories/types.ts";
import {
  bankLinks,
  bankTransactions,
  entries,
  recurringRules,
  transactions,
} from "../db/schema.ts";
import { addDays } from "../domain/dates/add-days.ts";
import { occurrenceId } from "../recurring-rules/occurrence-id.ts";
import {
  recurringRuleTemplateSchema,
  type RecurringRuleTemplate,
} from "../recurring-rules/recurring-rule-template-schema.ts";
import { mayAutoPost } from "./may-auto-post.ts";
import {
  MATCH_DAY_WINDOW,
  planBankMatches,
  type MatchCandidate,
} from "./plan-bank-matches.ts";

/** A Bank link as reconciliation needs it. */
export interface MatchLink {
  id: string;
  accountId: string;
  signMultiplier: number;
  /** The In transit account in the link's currency, when there is one. */
  inTransitAccountId: string | null;
}

/** A bank transaction that no Transaction stands for yet. */
export interface OpenBankTransaction {
  id: string;
  date: string;
  /** As the bank sent it, before the link's sign multiplier. */
  amountMinor: number;
}

/**
 * The Transaction that stands for a bank transaction: an Expected one to confirm, a
 * recorded one to link, or one whose In transit Entry the row settles.
 */
type BankTransactionPair =
  | { action: "confirm"; transactionId: string; transactionDate: string }
  | { action: "link"; transactionId: string }
  | { action: "settle"; transactionId: string; entryId: string };

/**
 * The Transaction that stands for a day of a Recurring rule: one of the Recurring
 * rule's own, or a bank-backed one that it may take.
 * - A Transaction that the Recurring rule made holds the day that its id names. If
 *   Bank sync moved it to the bank transaction's date, it still holds its first day.
 * - Another Transaction of the Recurring rule, such as an imported one, holds its date.
 * - A bank-backed Transaction that has no Recurring rule holds a day within
 *   `MATCH_DAY_WINDOW` of its date, paired the way a bank transaction pairs with an
 *   Expected Transaction. So does one that the Recurring rule took this way earlier.
 */
type OccurrenceHolder =
  | { kind: "recurringRule"; transactionId: string }
  | { kind: "bank"; transactionId: string; recurringRuleId: string | null };

/** The days on which a Transaction may stand for one of `days`. */
function windowAround(days: readonly string[]) {
  const sorted = [...days].sort();
  return {
    from: addDays(sorted[0], -MATCH_DAY_WINDOW),
    to: addDays(sorted[sorted.length - 1], MATCH_DAY_WINDOW),
  };
}

/**
 * Live Transactions with an Entry on the linked account in `range` that no
 * row of the link stands for yet. With an In transit account, also the
 * Transactions with an Entry on it and none on the linked account.
 */
async function findMatchCandidates(
  scope: RepositoryScope,
  link: MatchLink,
  range: { from: string; to: string },
) {
  const linked = alias(entries, "linked_entries");
  const rows = await scope.db
    .select({
      transactionId: transactions.id,
      entryId: entries.id,
      entryAccountId: entries.accountId,
      status: transactions.status,
      date: entries.date,
      transactionDate: transactions.date,
      amountMinor: entries.amountMinor,
      createdAt: transactions.createdAt,
    })
    .from(entries)
    .innerJoin(transactions, eq(transactions.id, entries.transactionId))
    .where(
      and(
        eq(entries.householdId, scope.householdId),
        eq(transactions.householdId, scope.householdId),
        link.inTransitAccountId === null
          ? eq(entries.accountId, link.accountId)
          : or(
              eq(entries.accountId, link.accountId),
              and(
                eq(entries.accountId, link.inTransitAccountId),
                notExists(
                  scope.db
                    .select({ id: linked.id })
                    .from(linked)
                    .where(
                      and(
                        eq(linked.householdId, scope.householdId),
                        eq(linked.transactionId, transactions.id),
                        eq(linked.accountId, link.accountId),
                        isNull(linked.deletedAt),
                      ),
                    ),
                ),
              ),
            ),
        isNull(entries.deletedAt),
        isNull(transactions.deletedAt),
        gte(entries.date, range.from),
        lte(entries.date, range.to),
        notExists(
          scope.db
            .select({ id: bankTransactions.id })
            .from(bankTransactions)
            .where(
              and(
                eq(bankTransactions.householdId, scope.householdId),
                eq(bankTransactions.linkId, link.id),
                eq(bankTransactions.transactionId, transactions.id),
              ),
            ),
        ),
      ),
    );
  return rows.map(({ entryAccountId, ...row }) => ({
    ...row,
    inTransit: entryAccountId !== link.accountId,
  }));
}

/**
 * The Transaction that stands for each of the link's open bank transactions, by
 * bank transaction id; a row without one is left out. A row pairs with a Transaction
 * of the same amount on the linked account, or on In transit, at most
 * `MATCH_DAY_WINDOW` days away, as `planBankMatches` chooses.
 */
async function pairBankTransactions(
  scope: RepositoryScope,
  link: MatchLink,
  rows: readonly OpenBankTransaction[],
) {
  const pairs = new Map<string, BankTransactionPair>();
  if (rows.length === 0) return pairs;
  const candidates = await findMatchCandidates(
    scope,
    link,
    windowAround(rows.map((row) => row.date)),
  );
  const candidateById = new Map(
    candidates.map((candidate) => [candidate.transactionId, candidate]),
  );
  const plan = planBankMatches(
    rows.map((row) => ({
      date: row.date,
      amountMinor: toEntryAmount(row.amountMinor, link),
    })),
    candidates,
  );
  for (const [index, row] of rows.entries()) {
    const match = plan[index];
    if (match.action === "create") continue;
    const candidate = candidateById.get(match.transactionId);
    if (!candidate) continue;
    pairs.set(
      row.id,
      match.action === "confirm"
        ? { ...match, transactionDate: candidate.transactionDate }
        : match,
    );
  }
  return pairs;
}

/**
 * The Transaction of the Recurring rule, live or deleted, that holds each of `days`.
 * A deleted one holds its day too, so a skipped occurrence stays skipped.
 */
async function recurringRuleHolders(
  scope: RepositoryScope,
  recurringRuleId: string,
  days: readonly string[],
) {
  const dayById = new Map(
    days.map((day) => [occurrenceId(recurringRuleId, day), day]),
  );
  const rows = await scope.db
    .select({ id: transactions.id, date: transactions.date })
    .from(transactions)
    .where(
      and(
        eq(transactions.householdId, scope.householdId),
        eq(transactions.recurringRuleId, recurringRuleId),
        or(
          inArray(transactions.date, [...days]),
          inArray(transactions.id, [...dayById.keys()]),
        ),
      ),
    );
  const holders = new Map<string, OccurrenceHolder>();
  for (const row of rows) {
    const day = dayById.get(row.id) ?? row.date;
    if (!holders.has(day)) {
      holders.set(day, { kind: "recurringRule", transactionId: row.id });
    }
  }
  return { holders, ids: new Set(rows.map((row) => row.id)) };
}

/**
 * Live Transactions that a bank transaction backs: each has a live Entry in `range`
 * with one of the template's accounts and amounts, and a bank transaction of a Bank
 * link on that account. One row per Transaction, at its earliest such Entry.
 */
async function findBankBacked(
  scope: RepositoryScope,
  templateEntries: RecurringRuleTemplate["entries"],
  range: { from: string; to: string },
) {
  if (templateEntries.length === 0) return [];
  const rows = await scope.db
    .select({
      transactionId: transactions.id,
      entryId: entries.id,
      recurringRuleId: transactions.recurringRuleId,
      source: transactions.source,
      status: transactions.status,
      date: entries.date,
      createdAt: transactions.createdAt,
    })
    .from(entries)
    .innerJoin(transactions, eq(transactions.id, entries.transactionId))
    .where(
      and(
        eq(entries.householdId, scope.householdId),
        eq(transactions.householdId, scope.householdId),
        isNull(entries.deletedAt),
        isNull(transactions.deletedAt),
        or(
          ...templateEntries.map((entry) =>
            and(
              eq(entries.accountId, entry.accountId),
              eq(entries.amountMinor, entry.amountMinor),
            ),
          ),
        ),
        gte(entries.date, range.from),
        lte(entries.date, range.to),
        exists(
          scope.db
            .select({ id: bankTransactions.id })
            .from(bankTransactions)
            .innerJoin(bankLinks, eq(bankLinks.id, bankTransactions.linkId))
            .where(
              and(
                eq(bankTransactions.householdId, scope.householdId),
                eq(bankLinks.householdId, scope.householdId),
                eq(bankTransactions.transactionId, transactions.id),
                eq(bankLinks.accountId, entries.accountId),
              ),
            ),
        ),
      ),
    )
    .orderBy(entries.date, entries.id);
  const seen = new Set<string>();
  return rows.filter((row) => {
    if (seen.has(row.transactionId)) return false;
    seen.add(row.transactionId);
    return true;
  });
}

/** The bank-backed Transaction that holds each of `days`, none of them in `taken`. */
async function bankHolders(
  scope: RepositoryScope,
  recurringRule: { id: string; template: RecurringRuleTemplate },
  days: readonly string[],
  taken: ReadonlySet<string>,
) {
  const holders = new Map<string, OccurrenceHolder>();
  if (days.length === 0) return holders;
  const candidates = (
    await findBankBacked(
      scope,
      recurringRule.template.entries,
      windowAround(days),
    )
  ).filter(
    (candidate) =>
      !taken.has(candidate.transactionId) &&
      (candidate.recurringRuleId === null ||
        (candidate.recurringRuleId === recurringRule.id &&
          candidate.source !== "recurring_rule")),
  );
  const candidateById = new Map(
    candidates.map((candidate) => [candidate.transactionId, candidate]),
  );
  // Every candidate already has the template's amounts, so giving all days and
  // candidates the same amount makes the plan pair them by date only.
  const plan = planBankMatches(
    days.map((date) => ({ date, amountMinor: 0 })),
    candidates.map((candidate): MatchCandidate => ({
      ...candidate,
      amountMinor: 0,
      inTransit: false,
    })),
  );
  for (const [index, day] of days.entries()) {
    const match = plan[index];
    if (match.action === "create") continue;
    const candidate = candidateById.get(match.transactionId);
    if (candidate) {
      holders.set(day, {
        kind: "bank",
        transactionId: candidate.transactionId,
        recurringRuleId: candidate.recurringRuleId,
      });
    }
  }
  return holders;
}

/** What holds each of `days` of the Recurring rule, by day; a day without a holder is free. */
async function occurrenceHolders(
  scope: RepositoryScope,
  recurringRule: { id: string; template: RecurringRuleTemplate },
  days: readonly string[],
): Promise<Map<string, OccurrenceHolder>> {
  const byRecurringRule = await recurringRuleHolders(
    scope,
    recurringRule.id,
    days,
  );
  const byBank = await bankHolders(
    scope,
    recurringRule,
    days.filter((day) => !byRecurringRule.holders.has(day)),
    byRecurringRule.ids,
  );
  return new Map([...byRecurringRule.holders, ...byBank]);
}

/** The ids among `transactionIds` that a bank transaction stands for. */
async function bankBackedIds(
  scope: RepositoryScope,
  transactionIds: readonly string[],
) {
  if (transactionIds.length === 0) return new Set<string>();
  const rows = await scope.db
    .select({ transactionId: bankTransactions.transactionId })
    .from(bankTransactions)
    .where(
      and(
        eq(bankTransactions.householdId, scope.householdId),
        inArray(bankTransactions.transactionId, [...transactionIds]),
      ),
    );
  return new Set(rows.flatMap((row) => row.transactionId ?? []));
}

const templateEntriesSchema = recurringRuleTemplateSchema.pick({
  entries: true,
});

/** Stops each Recurring rule that `mayAutoPost` refuses once the account has a Bank link from posting automatically. */
async function onAccountLinked(scope: WriteScope, accountId: string) {
  const autoPosting = await scope.db
    .select({ id: recurringRules.id, template: recurringRules.template })
    .from(recurringRules)
    .where(
      and(
        eq(recurringRules.householdId, scope.householdId),
        eq(recurringRules.autoPost, true),
      ),
    );
  const refused = autoPosting.flatMap((recurringRule) => {
    const parsed = templateEntriesSchema.safeParse(recurringRule.template);
    return parsed.success &&
      !mayAutoPost(parsed.data.entries, (id) => id === accountId)
      ? [recurringRule.id]
      : [];
  });
  if (refused.length === 0) return;
  await scope.db
    .update(recurringRules)
    .set({ autoPost: false, version: scope.version, updatedAt: sql`now()` })
    .where(
      and(
        eq(recurringRules.householdId, scope.householdId),
        inArray(recurringRules.id, refused),
      ),
    );
}

/**
 * Which Transaction stands for each bank transaction and each Recurring rule occurrence, and
 * the Recurring rules that may post automatically because no bank transaction will stand for
 * their Transactions.
 */
export const reconciliation = {
  pairBankTransactions,
  occurrenceHolders,
  bankBackedIds,
  onAccountLinked,
};
