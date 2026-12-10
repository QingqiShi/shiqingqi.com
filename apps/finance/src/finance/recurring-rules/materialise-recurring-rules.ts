import { eq } from "drizzle-orm";
import { householdRepository } from "../db/repositories/household-repository.ts";
import { recomputeDerived } from "../db/repositories/recompute-derived.ts";
import { recurringRuleRepository } from "../db/repositories/recurring-rule-repository.ts";
import { transactionRepository } from "../db/repositories/transaction-repository.ts";
import { transactions } from "../db/schema.ts";
import { setStatementTimeout } from "../db/set-statement-timeout.ts";
import type { FinanceDb } from "../db/types.ts";
import { withHousehold } from "../db/with-household.ts";
import { addDays } from "../domain/dates/add-days.ts";
import { todayInTimeZone } from "../domain/dates/today-in-time-zone.ts";
import { reconciliation } from "../reconciliation/reconciliation.ts";
import { DerivedTouches } from "../sync/derived-touches.ts";
import type { WriteContext } from "../sync/types.ts";
import { nextOccurrence, occurrencesBetween } from "./next-occurrence.ts";
import { occurrenceEntryId, occurrenceId } from "./occurrence-id.ts";
import {
  occurrenceFromTemplate,
  recurringRuleOccurrences,
  withActiveMember,
} from "./recurring-rule-occurrences.ts";
import {
  recurringRuleTemplateSchema,
  type RecurringRuleTemplate,
} from "./recurring-rule-template-schema.ts";

/** How many days ahead Expected Transactions are created. */
const MATERIALISE_DAYS_AHEAD = 7;
const MAX_OCCURRENCES_PER_RUN = 400;

type RecurringRule = Awaited<
  ReturnType<typeof recurringRuleRepository.findDue>
>[number];

async function createOccurrence(
  context: WriteContext,
  recurringRule: RecurringRule,
  template: RecurringRuleTemplate,
  day: string,
) {
  const { scope, today } = context;
  const id = occurrenceId(recurringRule.id, day);
  const status = recurringRule.autoPost && day <= today ? "posted" : "expected";
  const { entries, tagIds, ...fields } = occurrenceFromTemplate(
    template,
    (position) => occurrenceEntryId(recurringRule.id, day, position),
  );
  const inserted = await transactionRepository.insert(scope, {
    ...fields,
    id,
    status,
    date: day,
    recurringRuleId: recurringRule.id,
    source: "recurring_rule",
  });
  if (!inserted) return 0;
  await transactionRepository.replaceEntries(scope, id, day, entries);
  await transactionRepository.replaceTags(scope, id, tagIds);
  await transactionRepository.refreshSearchText(scope, eq(transactions.id, id));
  if (status === "posted") {
    for (const entry of entries) {
      context.touches.account(entry.accountId, day);
    }
  }
  return 1;
}

/**
 * Runs inside an open write. It creates the Expected Transactions of every
 * live Recurring rule up to a week ahead, moves each Recurring rule's
 * `next_on` past them, and posts the Transactions of `auto_post` Recurring
 * rules that are due.
 *
 * It creates no Transaction for a day on which the Recurring rule already
 * has a Transaction, so running it twice changes nothing. It also creates
 * none for a day that a bank-backed Transaction covers, such as one that
 * Bank sync made before the Recurring rule existed. Instead it sets the
 * Recurring rule on that Transaction and changes nothing else, as when Bank
 * sync confirms an Expected Transaction.
 *
 * Returns how many rows it wrote.
 */
export async function materialiseRecurringRulesInTransaction(
  context: WriteContext,
) {
  const { scope, today } = context;
  const horizon = addDays(today, MATERIALISE_DAYS_AHEAD);
  let written = 0;

  for (const recurringRule of await recurringRuleRepository.findDue(
    scope,
    horizon,
  )) {
    const days = occurrencesBetween(
      recurringRule,
      recurringRule.nextOn,
      horizon,
    ).slice(0, MAX_OCCURRENCES_PER_RUN);
    const parsed = recurringRuleTemplateSchema.safeParse(
      recurringRule.template,
    );
    const template = parsed.success
      ? await withActiveMember(scope, parsed.data)
      : null;
    if (
      days.length > 0 &&
      template &&
      (await recurringRuleOccurrences.isUsable(scope, template))
    ) {
      const holders = await reconciliation.occurrenceHolders(
        scope,
        { id: recurringRule.id, template },
        days,
      );
      for (const day of days) {
        const holder = holders.get(day);
        if (!holder) {
          written += await createOccurrence(
            context,
            recurringRule,
            template,
            day,
          );
        } else if (holder.kind === "bank" && holder.recurringRuleId === null) {
          await transactionRepository.patch(scope, holder.transactionId, {
            recurringRuleId: recurringRule.id,
          });
          written++;
        }
      }
    }
    const nextOn = nextOccurrence(
      recurringRule,
      addDays(days.at(-1) ?? horizon, 1),
    );
    if (nextOn !== recurringRule.nextOn) {
      await recurringRuleRepository.patch(scope, recurringRule.id, { nextOn });
      written++;
    }
  }

  const posted = await transactionRepository.postDueAutoPost(scope, today);
  for (const entry of await transactionRepository.findEntryAccounts(
    scope,
    posted.map((row) => row.id),
  )) {
    context.touches.account(entry.accountId, entry.date);
  }
  return written + posted.length;
}

/**
 * Materialises the Recurring rules of one Household in a write of its own,
 * as the daily cron does. "Today" is the Household's current day at `now`.
 */
export async function materialiseRecurringRules(
  db: FinanceDb,
  householdId: string,
  now = new Date(),
) {
  return withHousehold(db, householdId, async (scope) => {
    await setStatementTimeout(scope.db);
    const household = await householdRepository.lockForWrite(scope);
    if (!household) throw new Error("Household not found");
    const version = household.clock + 1;
    const context: WriteContext = {
      scope: { ...scope, version },
      today: todayInTimeZone(household.timezone, now),
      touches: new DerivedTouches(),
      actor: "server",
    };
    const written = await materialiseRecurringRulesInTransaction(context);
    if (written === 0) return { written, clock: household.clock };
    await recomputeDerived(context.scope, context.touches);
    await householdRepository.setClock(context.scope, version);
    return { written, clock: version };
  });
}
