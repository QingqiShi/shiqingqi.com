import { describe, expect, it } from "vitest";
import { testAccount } from "../transactions/testing/create-test-replica.ts";
import {
  buildNewRecurringRule,
  type NewRecurringRuleInput,
} from "./build-new-recurring-rule.ts";

function account(id: string, currency: string) {
  return testAccount(id, { ownerMemberId: "alex", currency });
}

const context = {
  accountById: new Map([
    ["current", account("current", "GBP")],
    ["savings", account("savings", "GBP")],
    ["us", account("us", "USD")],
  ]),
};

const input: NewRecurringRuleInput = {
  id: "recurringRule",
  name: "Netflix",
  kind: "expense",
  amountMinor: 1099,
  accountId: "current",
  toAccountId: "",
  payeeId: "netflix",
  categoryId: "fun",
  unit: "month",
  interval: 1,
  day: 15,
  nonBusinessDay: "stay",
  startsOn: "2026-01-01",
  endsOn: null,
  autoPost: false,
  today: "2026-10-10",
};

describe("buildNewRecurringRule", () => {
  it("makes a monthly expense whose first Expected is not in the past", () => {
    const result = buildNewRecurringRule(input, context);
    expect(result).toEqual({
      ok: true,
      args: {
        id: "recurringRule",
        name: "Netflix",
        unit: "month",
        interval: 1,
        dayOfMonth: 15,
        weekday: null,
        monthOfYear: null,
        nonBusinessDay: "stay",
        startsOn: "2026-01-01",
        endsOn: null,
        nextOn: "2026-10-15",
        autoPost: false,
        paused: false,
        template: {
          kind: "expense",
          categoryId: "fun",
          payeeId: "netflix",
          memberId: "alex",
          note: "",
          entries: [{ accountId: "current", amountMinor: -1099 }],
          tagIds: [],
        },
      },
    });
  });

  it("moves the first Expected off a weekend or a bank holiday", () => {
    const mortgage = { ...input, day: 1, nonBusinessDay: "next" as const };
    expect(
      buildNewRecurringRule({ ...mortgage, today: "2026-10-02" }, context),
    ).toMatchObject({
      ok: true,
      args: { nonBusinessDay: "next", nextOn: "2026-11-02" },
    });
    const salary = { ...input, day: 25, nonBusinessDay: "previous" as const };
    expect(
      buildNewRecurringRule({ ...salary, today: "2026-10-12" }, context),
    ).toMatchObject({ ok: true, args: { nextOn: "2026-10-23" } });
  });

  it("makes a weekly transfer with no category", () => {
    const result = buildNewRecurringRule(
      {
        ...input,
        kind: "transfer",
        toAccountId: "savings",
        unit: "week",
        day: 5,
        startsOn: "2026-10-20",
      },
      context,
    );
    expect(result.ok && result.args).toMatchObject({
      weekday: 5,
      dayOfMonth: null,
      nextOn: "2026-10-23",
      template: {
        kind: "transfer",
        categoryId: null,
        entries: [
          { accountId: "current", amountMinor: -1099 },
          { accountId: "savings", amountMinor: 1099 },
        ],
      },
    });
  });
});
