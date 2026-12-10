import { SCHEDULE_FIELDS } from "../domain/recurring-rules/schedule-fields.ts";
import { mayAutoPost } from "../reconciliation/may-auto-post.ts";
import { nextOccurrence } from "../recurring-rules/next-occurrence.ts";
import {
  recurringRuleTemplateSchema,
  type RecurringRuleTemplate,
} from "../recurring-rules/recurring-rule-template-schema.ts";
import { sameTemplate } from "../recurring-rules/same-template.ts";
import { MutationError } from "../sync/mutation-error.ts";
import {
  recurringRuleFieldsSchema,
  upsertRecurringRuleArgsSchema,
} from "../sync/mutation-schema.ts";
import { parseNewRow } from "../sync/parse-new-row.ts";
import type { RecurringRuleRow } from "../sync/row-schemas.ts";
import { invalid } from "./invalid.ts";
import { previousUpsertArgs } from "./previous-upsert-args.ts";
import { read } from "./read.ts";
import { stampAfter } from "./stamp-after.ts";
import {
  checkTransactionRows,
  namedRowReads,
  softDeleteTransaction,
} from "./transaction-mutations.ts";
import type {
  MutationArgs,
  MutationDraft,
  MutationScope,
  MutationSpecs,
} from "./types.ts";

type UpsertRecurringRuleArgs = MutationArgs<"upsertRecurringRule">;
type RecurringRuleFields = Omit<
  UpsertRecurringRuleArgs,
  "id" | "deleted" | "paused"
>;

/** What an upsert changes on an existing Recurring rule. */
interface RecurringRuleChange {
  /** The stored template, or null when it does not parse. */
  before: RecurringRuleTemplate | null;
  merged: RecurringRuleRow;
  scheduleChanged: boolean;
  templateChanged: boolean;
}

function storedTemplateOf(
  recurringRule: RecurringRuleRow,
): RecurringRuleTemplate | null {
  const parsed = recurringRuleTemplateSchema.safeParse(recurringRule.template);
  return parsed.success ? parsed.data : null;
}

export function recurringRuleChangeOf(
  existing: RecurringRuleRow,
  fields: RecurringRuleFields,
  paused: boolean | undefined,
  today: string,
): RecurringRuleChange {
  const before = storedTemplateOf(existing);
  const scheduleChanged = SCHEDULE_FIELDS.some(
    (field) => fields[field] !== undefined && fields[field] !== existing[field],
  );
  const templateChanged =
    fields.template !== undefined &&
    before !== null &&
    !sameTemplate(before, fields.template);
  const resumed = paused === false && existing.pausedAt !== null;
  const merged = { ...existing, ...fields };
  const nextOn =
    fields.nextOn ??
    (scheduleChanged || resumed
      ? nextOccurrence(merged, today)
      : existing.nextOn);
  return {
    before,
    merged: { ...merged, nextOn },
    scheduleChanged,
    templateChanged,
  };
}

/**
 * The template Entries whose accounts decide whether a Recurring rule may
 * post automatically after an upsert. Empty when the rule will not post
 * automatically.
 */
function autoPostEntriesOf(
  existing: RecurringRuleRow | undefined,
  args: Pick<UpsertRecurringRuleArgs, "autoPost" | "template">,
): RecurringRuleTemplate["entries"] {
  if (!(args.autoPost ?? existing?.autoPost)) return [];
  const template =
    args.template ?? (existing ? storedTemplateOf(existing) : null);
  return template?.entries ?? [];
}

function autoPostAfter(
  draft: MutationDraft,
  existing: RecurringRuleRow | undefined,
  args: UpsertRecurringRuleArgs,
  autoPost: boolean,
) {
  return (
    autoPost &&
    mayAutoPost(autoPostEntriesOf(existing, args), (accountId) =>
      draft.hasLive("bankLinks", { accountId }),
    )
  );
}

/**
 * Creates or changes a Recurring rule. When the schedule changes or the rule
 * resumes, the next occurrence is recalculated from today, so no missed
 * occurrence comes back. A Recurring rule cannot change kind. A Recurring
 * rule on an account with a Bank link does not post automatically, even when
 * the upsert asks for it, so that a Replica that does not yet know of the
 * link loses no other change. Deleting a Recurring rule also deletes its
 * Expected Transactions. The server decides what a schedule or template
 * change does to the Expected Transactions; see `rewriteExpected`.
 */
function upsertRecurringRule(
  scope: MutationScope,
  args: UpsertRecurringRuleArgs,
) {
  const { draft, context } = scope;
  const { id, deleted, paused, ...fields } = args;
  if (fields.template) checkTransactionRows(draft, fields.template);
  const pausedAt = (current: string | null) =>
    stampAfter(paused, current, context.now);

  const existing = draft.get("recurringRules", id);
  if (!existing) {
    const row = parseNewRow(
      recurringRuleFieldsSchema
        .omit({ paused: true })
        .partial()
        .required({ name: true, unit: true, startsOn: true, template: true }),
      fields,
    );
    const schedule = {
      interval: 1,
      dayOfMonth: null,
      weekday: null,
      monthOfYear: null,
      nonBusinessDay: "stay" as const,
      endsOn: null,
      autoPost: false,
      ...row,
    };
    draft.put("recurringRules", id, {
      id,
      householdId: context.householdId,
      ...schedule,
      autoPost: autoPostAfter(draft, undefined, args, schedule.autoPost),
      nextOn: row.nextOn ?? nextOccurrence(schedule, schedule.startsOn),
      pausedAt: pausedAt(null),
      version: 0,
      createdAt: context.now,
      updatedAt: context.now,
      deletedAt: null,
    });
    return;
  }
  if (existing.deletedAt && deleted !== false) {
    throw new MutationError("deleted");
  }
  const { before, merged } = recurringRuleChangeOf(
    existing,
    fields,
    paused,
    context.today,
  );
  if (fields.template && before && fields.template.kind !== before.kind) {
    invalid("A recurring rule cannot change kind");
  }
  draft.put("recurringRules", id, {
    ...merged,
    autoPost: autoPostAfter(draft, existing, args, merged.autoPost),
    pausedAt: pausedAt(existing.pausedAt),
    updatedAt: context.now,
    deletedAt: stampAfter(deleted, existing.deletedAt, scope.context.now),
  });
  if (!deleted) return;
  for (const transaction of draft.where("transactions", {
    recurringRuleId: id,
    status: "expected",
  })) {
    if (transaction.deletedAt === null) {
      softDeleteTransaction(scope, transaction);
    }
  }
}

export const recurringRuleMutations = {
  upsertRecurringRule: {
    reads: [
      ({ id, template, deleted }) => [
        read.get("recurringRules", [id]),
        ...(template ? namedRowReads(template) : []),
        deleted
          ? read.where("transactions", {
              recurringRuleId: id,
              status: "expected",
            })
          : undefined,
      ],
      (args, draft) => {
        const accountIds = new Set(
          autoPostEntriesOf(draft.get("recurringRules", args.id), args).map(
            (entry) => entry.accountId,
          ),
        );
        const expected = args.deleted
          ? draft.where("transactions", {
              recurringRuleId: args.id,
              status: "expected",
            })
          : [];
        return [
          ...[...accountIds].map((accountId) =>
            read.hasLive("bankLinks", { accountId }),
          ),
          ...expected.map((transaction) =>
            read.where("entries", { transactionId: transaction.id }),
          ),
        ];
      },
    ],
    apply: upsertRecurringRule,
    inverse: (snapshot, args) => [
      {
        name: "upsertRecurringRule",
        args: previousUpsertArgs(
          snapshot.tables.recurringRules.get(args.id),
          args,
          upsertRecurringRuleArgsSchema,
        ),
      },
    ],
  },
} satisfies Partial<MutationSpecs>;
