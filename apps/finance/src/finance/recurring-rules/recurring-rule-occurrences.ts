import { memberRepository } from "../db/repositories/member-repository.ts";
import { transactionRepository } from "../db/repositories/transaction-repository.ts";
import type { RepositoryScope } from "../db/repositories/types.ts";
import { sameSet } from "../domain/same-set.ts";
import {
  checkTransactionRows,
  namedRowReads,
} from "../mutations/transaction-mutations.ts";
import { reconciliation } from "../reconciliation/reconciliation.ts";
import { applyMutation } from "../sync/apply-mutation.ts";
import { createStrictDraft } from "../sync/create-strict-draft.ts";
import { loadReads } from "../sync/load-mutation-rows.ts";
import { MutationError } from "../sync/mutation-error.ts";
import type { TransactionPatch } from "../sync/mutation-schema.ts";
import type { WriteContext } from "../sync/types.ts";
import {
  nextOccurrence,
  type RecurringRuleSchedule,
} from "./next-occurrence.ts";
import { occurrenceEntryId } from "./occurrence-id.ts";
import type { RecurringRuleTemplate } from "./recurring-rule-template-schema.ts";
import { sameEntries } from "./same-template.ts";

/**
 * The fields, Entries and Tags of a Recurring rule's Transaction, made from
 * `template`. `entryId` gives the id of the Entry at each position.
 */
export function occurrenceFromTemplate(
  template: RecurringRuleTemplate,
  entryId: (position: number) => string,
) {
  return {
    kind: template.kind,
    categoryId: template.categoryId,
    payeeId: template.payeeId,
    memberId: template.memberId,
    note: template.note,
    entries: template.entries.map((entry, position) => ({
      id: entryId(position),
      accountId: entry.accountId,
      amountMinor: entry.amountMinor,
    })),
    tagIds: [...new Set(template.tagIds)],
  };
}

/** The template, with its Member kept only while that Member is active. Each Transaction of the Recurring rule takes the template this way. */
export async function withActiveMember(
  scope: RepositoryScope,
  template: RecurringRuleTemplate,
): Promise<RecurringRuleTemplate> {
  return {
    ...template,
    memberId: await memberRepository.activeIdOrNull(scope, template.memberId),
  };
}

/** False when the template names a row that a Transaction cannot use, such as a deleted account. */
async function isUsable(
  scope: RepositoryScope,
  template: RecurringRuleTemplate,
) {
  const strict = createStrictDraft();
  await loadReads(scope, strict, namedRowReads(template));
  try {
    checkTransactionRows(strict.draft, template);
    return true;
  } catch (error) {
    if (error instanceof MutationError) return false;
    throw error;
  }
}

interface RecurringRuleTransaction {
  id: string;
  date: string;
  status: "posted" | "expected";
  deletedAt: unknown;
}

function isOccurrence(schedule: RecurringRuleSchedule, day: string) {
  return nextOccurrence(schedule, day) === day;
}

/**
 * What a schedule change does to a Recurring rule's Transactions from today
 * on, so that its Expected Transactions match the new schedule and
 * Materialise adds no second one next to them. It deletes each live Expected
 * Transaction that is off the new schedule. It restores each deleted
 * Expected Transaction that is on the new schedule but was not on the old
 * one, because an earlier schedule change deleted it. It skips the restore
 * when a live Transaction of the Recurring rule already has that day. A
 * skipped occurrence was on the old schedule, so it stays skipped.
 */
function rescheduleExpected<Row extends RecurringRuleTransaction>(
  before: RecurringRuleSchedule,
  after: RecurringRuleSchedule,
  rows: readonly Row[],
) {
  const remove: Row[] = [];
  const restore: Row[] = [];
  const liveDays = new Set<string>();
  for (const row of rows) {
    if (row.deletedAt !== null) continue;
    if (row.status === "expected" && !isOccurrence(after, row.date)) {
      remove.push(row);
    } else {
      liveDays.add(row.date);
    }
  }
  const deleted = rows
    .filter((row) => row.deletedAt !== null && row.status === "expected")
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  for (const row of deleted) {
    if (
      !liveDays.has(row.date) &&
      isOccurrence(after, row.date) &&
      !isOccurrence(before, row.date)
    ) {
      restore.push(row);
      liveDays.add(row.date);
    }
  }
  return { remove, restore };
}

interface DetailedTransaction {
  id: string;
  date: string;
  kind: RecurringRuleTemplate["kind"];
  categoryId: string | null;
  payeeId: string | null;
  memberId: string | null;
  note: string;
  /** The live Entries, in order. */
  entries: readonly { id: string; accountId: string; amountMinor: number }[];
  tagIds: readonly string[];
}

const LABEL_FIELDS = ["categoryId", "payeeId", "memberId", "note"] as const;

/** Every field of `template` as a patch for `row`; the Entry at each position keeps its id. */
function templatePatch(
  recurringRuleId: string,
  template: RecurringRuleTemplate,
  row: DetailedTransaction,
) {
  return occurrenceFromTemplate(
    template,
    (position) =>
      row.entries.at(position)?.id ??
      occurrenceEntryId(recurringRuleId, row.date, position),
  );
}

/**
 * What a template change does to one Expected Transaction, so that it looks
 * as Materialise would make it from the new template. The patch covers only
 * the fields that the change touched, so a field that a Member edited on the
 * Transaction stays when the template keeps it. A Transaction whose kind a
 * Member changed stays as it is.
 */
function retemplatePatch(
  recurringRuleId: string,
  before: RecurringRuleTemplate,
  after: RecurringRuleTemplate,
  row: DetailedTransaction,
): TransactionPatch {
  const patch: TransactionPatch = {};
  if (row.kind !== after.kind) return patch;
  const target = templatePatch(recurringRuleId, after, row);
  for (const field of LABEL_FIELDS) {
    if (before[field] !== after[field] && row[field] !== target[field]) {
      Object.assign(patch, { [field]: target[field] });
    }
  }
  if (
    !sameSet(before.tagIds, after.tagIds) &&
    !sameSet(row.tagIds, target.tagIds)
  ) {
    patch.tagIds = target.tagIds;
  }
  if (
    !sameEntries(before.entries, after.entries) &&
    !sameEntries(row.entries, target.entries)
  ) {
    patch.entries = target.entries;
  }
  return patch;
}

/** What changed on a Recurring rule, which its Expected Transactions from today on must follow. */
interface RecurringRuleRewrite {
  recurringRuleId: string;
  /** Set when the schedule changed. */
  schedules: {
    before: RecurringRuleSchedule;
    after: RecurringRuleSchedule;
  } | null;
  /** The template the Recurring rule has now; null when the stored one does not parse. */
  template: RecurringRuleTemplate | null;
  /** Set when the template changed: the template before the change. */
  previousTemplate: RecurringRuleTemplate | null;
}

/**
 * Makes the Recurring rule's Expected Transactions from today on follow a
 * schedule or template change. A schedule change deletes and restores them
 * as `rescheduleExpected` says. Then each Expected Transaction that no bank
 * transaction is matched to takes the template. A restored one takes the
 * whole template, as Materialise would make it, unless the template names a
 * row that a Transaction cannot use. After a template change, a kept one
 * takes what changed.
 */
async function rewriteExpected(
  context: WriteContext,
  {
    recurringRuleId,
    schedules,
    template,
    previousTemplate,
  }: RecurringRuleRewrite,
) {
  const { scope, today } = context;
  const rows = await transactionRepository.findOfRecurringRuleFrom(
    scope,
    recurringRuleId,
    today,
  );
  const { remove, restore } = schedules
    ? rescheduleExpected(schedules.before, schedules.after, rows)
    : { remove: [], restore: [] };
  for (const row of remove) {
    await transactionRepository.softDelete(scope, row.id);
  }
  for (const row of restore) {
    await transactionRepository.restore(scope, row.id);
  }
  if (!template) return;
  const removed = new Set(remove.map((row) => row.id));
  const kept = previousTemplate
    ? rows.filter(
        (row) =>
          row.deletedAt === null &&
          row.status === "expected" &&
          !removed.has(row.id),
      )
    : [];
  const ids = [...restore, ...kept].map((row) => row.id);
  if (ids.length === 0) return;
  const [bankBacked, entriesOf, tagIdsOf, before, after] = await Promise.all([
    reconciliation.bankBackedIds(scope, ids),
    transactionRepository.findEntriesOf(scope, ids),
    transactionRepository.findTagIdsOf(scope, ids),
    previousTemplate && withActiveMember(scope, previousTemplate),
    withActiveMember(scope, template),
  ]);
  const detailed = (row: (typeof rows)[number]) => ({
    ...row,
    entries: entriesOf.get(row.id) ?? [],
    tagIds: tagIdsOf.get(row.id) ?? [],
  });
  const patches: { id: string; patch: TransactionPatch }[] = [];
  if (restore.length > 0 && (await isUsable(scope, after))) {
    for (const row of restore) {
      patches.push({
        id: row.id,
        patch: templatePatch(recurringRuleId, after, detailed(row)),
      });
    }
  }
  if (before) {
    for (const row of kept) {
      patches.push({
        id: row.id,
        patch: retemplatePatch(recurringRuleId, before, after, detailed(row)),
      });
    }
  }
  for (const { id, patch } of patches) {
    if (bankBacked.has(id) || Object.keys(patch).length === 0) continue;
    await applyMutation(context, {
      name: "updateTransaction",
      args: { id, patch },
    });
  }
}

export const recurringRuleOccurrences = {
  isUsable,
  rewriteExpected,
};
