import type { recurringRules } from "../../db/schema.ts";
import { addDays, daysBetween } from "../../domain/dates/add-days.ts";
import { nameBasedUuid } from "../../ids/name-based-uuid.ts";
import {
  nextOccurrence,
  occurrencesBetween,
  type RecurringRuleSchedule,
} from "../../recurring-rules/next-occurrence.ts";
import { occurrenceId } from "../../recurring-rules/occurrence-id.ts";
import type { RecurringRuleTemplate } from "../../recurring-rules/recurring-rule-template-schema.ts";
import { minorOf, type SyntheticContext } from "./create-synthetic-context.ts";
import type { SyntheticLedger } from "./create-synthetic-ledger.ts";
import {
  SYNTHETIC_RECURRING_RULES,
  type SyntheticRecurringRule,
} from "./synthetic-recurring-rules.ts";

const EXPECTED_WINDOW_DAYS = 7;

export function addSyntheticRecurringRules(
  {
    prng,
    id,
    today,
    version,
    householdId,
    memberOf,
    categoryId,
    payeeId,
    accountId,
  }: SyntheticContext,
  { add }: SyntheticLedger,
  { start, openedAt }: { start: string; openedAt: Date },
) {
  // recurring rules and their occurrences

  const recurringRuleRows: (typeof recurringRules.$inferInsert)[] = [];
  const occurrenceDays = new Map<string, string[]>();
  const expectedHorizon = addDays(today, EXPECTED_WINDOW_DAYS);
  for (const spec of SYNTHETIC_RECURRING_RULES) {
    // The seed ids keep their `rule` prefix, so that reseeding finds the rows made before.
    const recurringRuleId = id("rule", spec.key);
    const base: RecurringRuleSchedule = {
      unit: "month",
      interval: 1,
      dayOfMonth: spec.dayOfMonth,
      weekday: null,
      monthOfYear: null,
      nonBusinessDay: "stay",
      startsOn: start,
      endsOn: null,
    };
    const schedule = {
      ...base,
      startsOn: nextOccurrence(base, start),
    };
    const amountMinor = minorOf(spec.amount);
    const template: RecurringRuleTemplate = {
      kind: spec.kind,
      categoryId: spec.category ? categoryId(spec.category) : null,
      payeeId: spec.payee ? payeeId(spec.payee) : null,
      memberId: memberOf(spec.member),
      note: "",
      entries: recurringRuleEntries(spec, amountMinor).map((entry) => ({
        accountId: accountId(entry.account),
        amountMinor: entry.amountMinor,
      })),
      tagIds: [],
    };
    const days = occurrencesBetween(
      schedule,
      schedule.startsOn,
      expectedHorizon,
    );
    occurrenceDays.set(
      spec.key,
      days.filter((day) => day <= today),
    );
    recurringRuleRows.push({
      id: recurringRuleId,
      householdId,
      name: spec.name,
      unit: "month",
      interval: 1,
      dayOfMonth: spec.dayOfMonth,
      startsOn: schedule.startsOn,
      nextOn: nextOccurrence(schedule, addDays(expectedHorizon, 1)),
      autoPost: spec.autoPost,
      template,
      version,
      createdAt: openedAt,
      updatedAt: openedAt,
    });

    for (const day of days) {
      const overdue =
        !spec.autoPost && day <= today && daysBetween(day, today) < 3;
      const status = day > today || overdue ? "expected" : "posted";
      const factor =
        spec.varies && day <= today
          ? 1 + spec.varies * (prng.next() * 2 - 1)
          : 1;
      const occurrenceAmount = Math.round(amountMinor * factor);
      const entries = recurringRuleEntries(spec, occurrenceAmount);
      add({
        id: occurrenceId(recurringRuleId, day),
        kind: spec.kind,
        status,
        date: day,
        categoryId: spec.category ? categoryId(spec.category) : null,
        payeeId: spec.payee ? payeeId(spec.payee) : null,
        memberId: memberOf(spec.member),
        recurringRuleId,
        source: "recurring_rule",
        entries: entries.map((entry, index) => ({
          ...entry,
          id: nameBasedUuid(`rule:${recurringRuleId}:${day}:${String(index)}`),
        })),
      });
    }
  }

  return { recurringRuleRows, occurrenceDays };
}

function recurringRuleEntries(
  spec: SyntheticRecurringRule,
  amountMinor: number,
) {
  if (spec.kind === "income") {
    return [{ account: spec.account, amountMinor }];
  }
  if (spec.kind === "expense") {
    return [{ account: spec.account, amountMinor: -amountMinor }];
  }
  const to = spec.toAccount;
  if (!to)
    throw new Error(
      `Recurring rule ${spec.key} is a transfer with no target account`,
    );
  return [
    { account: spec.account, amountMinor: -amountMinor },
    { account: to, amountMinor },
  ];
}
