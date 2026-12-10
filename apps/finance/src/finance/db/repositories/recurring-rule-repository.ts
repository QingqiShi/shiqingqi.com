import { and, eq, isNull, lte, or, sql } from "drizzle-orm";
import { recurringRules } from "../schema.ts";
import { householdRows, stamped } from "./household-rows.ts";
import type { RepositoryScope, WriteScope } from "./types.ts";

type NewRecurringRule = Omit<
  typeof recurringRules.$inferInsert,
  | "householdId"
  | "version"
  | "createdAt"
  | "updatedAt"
  | "deletedAt"
  | "pausedAt"
>;
type RecurringRulePatch = Partial<Omit<NewRecurringRule, "id">> & {
  paused?: boolean;
  deleted?: boolean;
};

const recurringRuleRows = householdRows(recurringRules);

export const recurringRuleRepository = {
  findById: recurringRuleRows.findById,

  /** Recurring rules that are live and have an occurrence on or before `horizon`. */
  async findDue(scope: RepositoryScope, horizon: string) {
    return scope.db
      .select()
      .from(recurringRules)
      .where(
        and(
          eq(recurringRules.householdId, scope.householdId),
          isNull(recurringRules.deletedAt),
          isNull(recurringRules.pausedAt),
          lte(recurringRules.nextOn, horizon),
          or(
            isNull(recurringRules.endsOn),
            lte(recurringRules.nextOn, recurringRules.endsOn),
          ),
        ),
      )
      .orderBy(recurringRules.nextOn, recurringRules.id);
  },

  insert: (scope: WriteScope, row: NewRecurringRule) =>
    recurringRuleRows.insert(scope, stamped(scope, row)),

  patch: (
    scope: WriteScope,
    id: string,
    { paused, deleted, ...fields }: RecurringRulePatch,
  ) =>
    recurringRuleRows.patch(
      scope,
      id,
      {
        ...fields,
        ...(paused === undefined
          ? {}
          : { pausedAt: paused ? sql`now()` : null }),
      },
      deleted,
    ),

  /** Points every Recurring rule template that names one Payee at another. */
  async repointTemplatePayee(
    scope: WriteScope,
    fromId: string,
    intoId: string,
  ) {
    await scope.db
      .update(recurringRules)
      .set({
        template: sql`jsonb_set(${recurringRules.template}, '{payeeId}', to_jsonb(${intoId}::text))`,
        version: scope.version,
        updatedAt: sql`now()`,
      })
      .where(
        and(
          eq(recurringRules.householdId, scope.householdId),
          sql`${recurringRules.template} ->> 'payeeId' = ${fromId}`,
        ),
      );
  },
};
