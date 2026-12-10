import { randomUUID } from "node:crypto";
import { and, asc, eq, isNull } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  dailyBalances,
  households,
  members,
  recurringRules,
  transactions,
} from "../db/schema.ts";
import { createTestDb, type TestDb } from "../db/testing/create-test-db.ts";
import {
  seedTestHousehold,
  type SeededHousehold,
} from "../db/testing/seed-test-household.ts";
import { applyMutations } from "../sync/apply-mutations.ts";
import { materialiseRecurringRules } from "./materialise-recurring-rules.ts";
import { occurrenceId } from "./occurrence-id.ts";

let db: TestDb;
let home: SeededHousehold;

beforeEach(async () => {
  db = await createTestDb();
  home = await seedTestHousehold(db);
});

afterEach(async () => {
  await db.close();
});

async function createRecurringRule(
  fields: Record<string, unknown>,
  now = new Date("2026-01-25T12:00:00Z"),
) {
  const id = randomUUID();
  await push(
    "upsertRecurringRule",
    {
      id,
      name: "Rent",
      unit: "month",
      startsOn: "2026-01-31",
      template: {
        kind: "expense",
        categoryId: home.groceriesId,
        payeeId: home.grocerId,
        entries: [{ accountId: home.currentId, amountMinor: -120_000 }],
      },
      ...fields,
    },
    now,
  );
  return id;
}

async function push(name: string, args: Record<string, unknown>, now: Date) {
  const result = await applyMutations(
    db,
    home.householdId,
    { clientId: randomUUID(), mutations: [{ id: randomUUID(), name, args }] },
    now,
  );
  expect(result.rejected).toEqual([]);
}

function storedDailyBalances() {
  return db
    .select({
      day: dailyBalances.day,
      balanceMinor: dailyBalances.balanceMinor,
    })
    .from(dailyBalances);
}

function recurringRuleTransactions(recurringRuleId: string) {
  return db
    .select({
      id: transactions.id,
      date: transactions.date,
      status: transactions.status,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.recurringRuleId, recurringRuleId),
        isNull(transactions.deletedAt),
      ),
    )
    .orderBy(asc(transactions.date));
}

describe("materialiseRecurringRules", () => {
  it("creates Expected transactions a week ahead, clamped to the month's end, once", async () => {
    const recurringRuleId = await createRecurringRule({});
    expect(await recurringRuleTransactions(recurringRuleId)).toEqual([
      {
        id: occurrenceId(recurringRuleId, "2026-01-31"),
        date: "2026-01-31",
        status: "expected",
      },
    ]);

    const late = new Date("2026-02-22T12:00:00Z");
    const first = await materialiseRecurringRules(db, home.householdId, late);
    const second = await materialiseRecurringRules(db, home.householdId, late);

    expect(first.written).toBeGreaterThan(0);
    expect(second).toEqual({ written: 0, clock: first.clock });
    expect(await recurringRuleTransactions(recurringRuleId)).toEqual([
      {
        id: occurrenceId(recurringRuleId, "2026-01-31"),
        date: "2026-01-31",
        status: "expected",
      },
      {
        id: occurrenceId(recurringRuleId, "2026-02-28"),
        date: "2026-02-28",
        status: "expected",
      },
    ]);
    const [recurringRule] = await db
      .select()
      .from(recurringRules)
      .where(eq(recurringRules.id, recurringRuleId));
    expect(recurringRule.nextOn).toBe("2026-03-31");
    const [household] = await db.select().from(households);
    expect(household.clock).toBe(first.clock);
  });

  it("makes new occurrences Shared once the recurring rule's Member is removed", async () => {
    const recurringRuleId = await createRecurringRule({
      template: {
        kind: "expense",
        categoryId: home.groceriesId,
        payeeId: home.grocerId,
        memberId: home.partnerId,
        entries: [{ accountId: home.currentId, amountMinor: -120_000 }],
      },
    });
    await db
      .update(members)
      .set({ deletedAt: new Date("2026-02-01T12:00:00Z") })
      .where(eq(members.id, home.partnerId));

    await materialiseRecurringRules(
      db,
      home.householdId,
      new Date("2026-02-22T12:00:00Z"),
    );

    const rows = await db
      .select({ date: transactions.date, memberId: transactions.memberId })
      .from(transactions)
      .where(eq(transactions.recurringRuleId, recurringRuleId))
      .orderBy(asc(transactions.date));
    expect(rows).toEqual([
      { date: "2026-01-31", memberId: home.partnerId },
      { date: "2026-02-28", memberId: null },
    ]);
  });

  it("does not bring back a skipped occurrence", async () => {
    const recurringRuleId = await createRecurringRule({});
    const skippedId = occurrenceId(recurringRuleId, "2026-01-31");
    await push(
      "skipExpected",
      { id: skippedId },
      new Date("2026-01-26T12:00:00Z"),
    );
    await db.update(recurringRules).set({ nextOn: "2026-01-31" });

    await materialiseRecurringRules(
      db,
      home.householdId,
      new Date("2026-01-25T12:00:00Z"),
    );

    expect(await recurringRuleTransactions(recurringRuleId)).toEqual([]);
  });

  it("posts auto_post occurrences on their day and moves the balance", async () => {
    const recurringRuleId = await createRecurringRule(
      { autoPost: true, startsOn: "2026-02-01", dayOfMonth: 1 },
      new Date("2026-01-28T12:00:00Z"),
    );
    expect(await recurringRuleTransactions(recurringRuleId)).toEqual([
      expect.objectContaining({ date: "2026-02-01", status: "expected" }),
    ]);

    await materialiseRecurringRules(
      db,
      home.householdId,
      new Date("2026-02-01T08:00:00Z"),
    );

    expect(await recurringRuleTransactions(recurringRuleId)).toEqual([
      expect.objectContaining({ date: "2026-02-01", status: "posted" }),
    ]);
    expect(await storedDailyBalances()).toEqual([
      { day: "2026-02-01", balanceMinor: -120_000 },
    ]);
  });
});
