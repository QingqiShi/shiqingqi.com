import { randomUUID } from "node:crypto";
import { eq, isNull } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import {
  bankLinks,
  bankTransactions,
  providerKeys,
  households,
  recurringRules,
  transactions,
} from "../db/schema.ts";
import { materialiseRecurringRules } from "./materialise-recurring-rules.ts";
import { occurrenceId } from "./occurrence-id.ts";
import {
  storedDailyBalances,
  createRecurringRule,
  db,
  home,
  insertImported,
  push,
  recurringRuleDays,
  recurringRuleTransactions,
  setUpRecurringRuleTestHousehold,
} from "./test-recurring-rule-occurrences.ts";

setUpRecurringRuleTestHousehold();

describe("a schedule change", () => {
  it("keeps one Expected per occurrence when the schedule changes", async () => {
    const now = new Date("2026-10-26T12:00:00Z");
    const recurringRuleId = await createRecurringRule(
      { startsOn: "2026-10-01", dayOfMonth: 1, nextOn: "2026-11-01" },
      now,
    );
    expect(await recurringRuleDays(recurringRuleId)).toEqual(["2026-11-01"]);

    await push(
      "upsertRecurringRule",
      { id: recurringRuleId, nonBusinessDay: "next" },
      now,
    );
    expect(await recurringRuleDays(recurringRuleId)).toEqual(["2026-11-02"]);

    await push(
      "upsertRecurringRule",
      { id: recurringRuleId, nonBusinessDay: "previous" },
      now,
    );
    expect(await recurringRuleDays(recurringRuleId)).toEqual(["2026-10-30"]);

    await push(
      "upsertRecurringRule",
      { id: recurringRuleId, nonBusinessDay: "stay" },
      now,
    );
    expect(await recurringRuleDays(recurringRuleId)).toEqual(["2026-11-01"]);

    await push(
      "upsertRecurringRule",
      { id: recurringRuleId, nonBusinessDay: "next" },
      now,
    );
    expect(await recurringRuleDays(recurringRuleId)).toEqual(["2026-11-02"]);
  });

  it("keeps a skipped occurrence skipped when the schedule keeps its day", async () => {
    const now = new Date("2026-10-26T12:00:00Z");
    const recurringRuleId = await createRecurringRule(
      { startsOn: "2026-10-01", dayOfMonth: 1, nextOn: "2026-11-01" },
      now,
    );
    await push(
      "skipExpected",
      { id: occurrenceId(recurringRuleId, "2026-11-01") },
      now,
    );

    await push(
      "upsertRecurringRule",
      { id: recurringRuleId, startsOn: "2026-09-01" },
      now,
    );

    expect(await recurringRuleDays(recurringRuleId)).toEqual([]);
  });

  it("leaves past Expected transactions alone when the schedule changes", async () => {
    const recurringRuleId = await createRecurringRule(
      { startsOn: "2026-10-01", dayOfMonth: 1 },
      new Date("2026-09-28T12:00:00Z"),
    );
    expect(await recurringRuleDays(recurringRuleId)).toEqual(["2026-10-01"]);

    await push(
      "upsertRecurringRule",
      { id: recurringRuleId, nonBusinessDay: "next" },
      new Date("2026-10-26T12:00:00Z"),
    );

    expect(await recurringRuleDays(recurringRuleId)).toEqual([
      "2026-10-01",
      "2026-11-02",
    ]);
  });

  it("adds no second occurrence next to an imported one when the schedule changes", async () => {
    const now = new Date("2026-10-26T12:00:00Z");
    const recurringRuleId = await createRecurringRule(
      { startsOn: "2026-10-01", dayOfMonth: 1, nextOn: "2026-12-01" },
      now,
    );
    const importedId = await insertImported(recurringRuleId, "2026-11-01");

    await push(
      "upsertRecurringRule",
      { id: recurringRuleId, startsOn: "2026-09-01" },
      now,
    );

    expect(await recurringRuleTransactions(recurringRuleId)).toEqual([
      { id: importedId, date: "2026-11-01", status: "expected" },
    ]);
  });

  it("posts an imported auto_post occurrence once when the recurring rule resumes on its day", async () => {
    const now = new Date("2026-11-01T12:00:00Z");
    const recurringRuleId = await createRecurringRule(
      {
        startsOn: "2026-10-01",
        dayOfMonth: 1,
        nextOn: "2026-12-01",
        autoPost: true,
        paused: true,
      },
      new Date("2026-10-26T12:00:00Z"),
    );
    const importedId = await insertImported(recurringRuleId, "2026-11-01");

    await push(
      "upsertRecurringRule",
      { id: recurringRuleId, paused: false },
      now,
    );

    expect(await recurringRuleTransactions(recurringRuleId)).toEqual([
      { id: importedId, date: "2026-11-01", status: "posted" },
    ]);
    expect(await storedDailyBalances()).toEqual([
      { day: "2026-11-01", balanceMinor: -120_000 },
    ]);
  });

  it("does not bring back an occurrence that Bank sync confirmed on another day", async () => {
    const now = new Date("2026-10-26T12:00:00Z");
    const recurringRuleId = await createRecurringRule(
      { startsOn: "2026-10-01", dayOfMonth: 1, nextOn: "2026-11-01" },
      now,
    );
    const id = occurrenceId(recurringRuleId, "2026-11-01");
    await push("confirmExpected", { id, patch: { date: "2026-10-30" } }, now);

    await push(
      "upsertRecurringRule",
      { id: recurringRuleId, startsOn: "2026-09-01" },
      now,
    );

    expect(await recurringRuleTransactions(recurringRuleId)).toEqual([
      { id, date: "2026-10-30", status: "posted" },
    ]);
  });

  it("creates the occurrence of a day that a moved occurrence now has", async () => {
    const now = new Date("2026-10-28T12:00:00Z");
    const recurringRuleId = await createRecurringRule(
      { unit: "week", startsOn: "2026-10-27", nextOn: "2026-12-01" },
      now,
    );
    const movedId = await insertImported(recurringRuleId, "2026-11-03", {
      id: occurrenceId(recurringRuleId, "2026-10-27"),
    });
    await db.update(recurringRules).set({ nextOn: "2026-10-27" });

    await materialiseRecurringRules(db, home.householdId, now);

    const rows = await recurringRuleTransactions(recurringRuleId);
    expect(rows.map((row) => row.id).sort()).toEqual(
      [movedId, occurrenceId(recurringRuleId, "2026-11-03")].sort(),
    );
    expect(rows.map((row) => row.date)).toEqual(["2026-11-03", "2026-11-03"]);
  });

  it("restores one occurrence for a day that has two deleted ones", async () => {
    const now = new Date("2026-10-26T12:00:00Z");
    const recurringRuleId = await createRecurringRule(
      { startsOn: "2026-10-01", dayOfMonth: 1, nextOn: "2026-12-01" },
      now,
    );
    await insertImported(recurringRuleId, "2026-11-01");
    await insertImported(recurringRuleId, "2026-11-01", {
      id: occurrenceId(recurringRuleId, "2026-11-01"),
      deletedAt: new Date("2026-10-20T12:00:00Z"),
    });

    await push(
      "upsertRecurringRule",
      { id: recurringRuleId, nonBusinessDay: "next" },
      now,
    );
    expect(await recurringRuleDays(recurringRuleId)).toEqual(["2026-11-02"]);

    await push(
      "upsertRecurringRule",
      { id: recurringRuleId, nonBusinessDay: "stay" },
      now,
    );
    expect(await recurringRuleDays(recurringRuleId)).toEqual(["2026-11-01"]);
  });
});

describe("a bank-backed Transaction on an occurrence's day", () => {
  const now = new Date("2026-01-25T12:00:00Z");
  let linkId: string | undefined;

  beforeEach(() => {
    linkId = undefined;
  });

  async function currentAccountLink() {
    if (linkId) return linkId;
    const providerKeyId = randomUUID();
    linkId = randomUUID();
    await db.insert(providerKeys).values({
      id: providerKeyId,
      householdId: home.householdId,
      label: "Lunch Flow",
      version: 1,
    });
    await db.insert(bankLinks).values({
      id: linkId,
      householdId: home.householdId,
      providerKeyId,
      accountId: home.currentId,
      providerAccountId: "provider-current",
      currency: "GBP",
      version: 1,
    });
    return linkId;
  }

  /** A posted payment from the current account, matched to a bank transaction of it unless `backed` is false. */
  async function recordPayment(
    date: string,
    { amountMinor = -120_000, backed = true } = {},
  ) {
    const id = randomUUID();
    await push(
      "createTransaction",
      {
        id,
        kind: "expense",
        date,
        categoryId: home.groceriesId,
        entries: [{ id: randomUUID(), accountId: home.currentId, amountMinor }],
      },
      now,
    );
    if (backed) {
      await db.insert(bankTransactions).values({
        id: randomUUID(),
        householdId: home.householdId,
        linkId: await currentAccountLink(),
        providerTxId: randomUUID(),
        date,
        amountMinor,
        currency: "GBP",
        raw: {},
        state: "matched",
        transactionId: id,
        version: 1,
      });
    }
    return id;
  }

  async function transaction(id: string) {
    const [row] = await db
      .select({
        recurringRuleId: transactions.recurringRuleId,
        date: transactions.date,
        status: transactions.status,
        categoryId: transactions.categoryId,
        payeeId: transactions.payeeId,
        version: transactions.version,
      })
      .from(transactions)
      .where(eq(transactions.id, id));
    return row;
  }

  it("gives the Transaction the Recurring rule and creates no occurrence", async () => {
    const paymentId = await recordPayment("2026-01-31");
    const before = await transaction(paymentId);

    const recurringRuleId = await createRecurringRule({}, now);

    expect(await recurringRuleTransactions(recurringRuleId)).toEqual([
      { id: paymentId, date: "2026-01-31", status: "posted" },
    ]);
    const [household] = await db.select().from(households);
    expect(await transaction(paymentId)).toEqual({
      ...before,
      recurringRuleId,
      version: household.clock,
    });
  });

  it("posts nothing twice for a Recurring rule that posts automatically from before the Bank link", async () => {
    const paymentId = await recordPayment("2026-01-31");
    const recurringRuleId = await createRecurringRule(
      { startsOn: "2026-02-01", dayOfMonth: 1 },
      new Date("2026-01-31T12:00:00Z"),
    );
    await db
      .update(recurringRules)
      .set({ autoPost: true })
      .where(eq(recurringRules.id, recurringRuleId));

    await materialiseRecurringRules(
      db,
      home.householdId,
      new Date("2026-02-01T08:00:00Z"),
    );

    expect(await recurringRuleTransactions(recurringRuleId)).toEqual([
      { id: paymentId, date: "2026-01-31", status: "posted" },
    ]);
    expect(await storedDailyBalances()).toEqual([
      { day: "2026-01-31", balanceMinor: -120_000 },
    ]);
  });

  it("gives one Transaction to one Recurring rule only", async () => {
    const paymentId = await recordPayment("2026-01-31");

    const firstId = await createRecurringRule({}, now);
    const secondId = await createRecurringRule({ name: "Rent again" }, now);

    expect(await recurringRuleTransactions(firstId)).toEqual([
      { id: paymentId, date: "2026-01-31", status: "posted" },
    ]);
    expect(await recurringRuleTransactions(secondId)).toEqual([
      {
        id: occurrenceId(secondId, "2026-01-31"),
        date: "2026-01-31",
        status: "expected",
      },
    ]);
  });

  it("gives each of two Recurring rules with the same amount its own Transaction", async () => {
    const paymentIds = [
      await recordPayment("2026-01-31"),
      await recordPayment("2026-01-31"),
    ];

    const recurringRuleIds = [
      await createRecurringRule({}, now),
      await createRecurringRule({ name: "Rent again" }, now),
    ];

    const adopted = await db
      .select({
        id: transactions.id,
        recurringRuleId: transactions.recurringRuleId,
      })
      .from(transactions)
      .where(isNull(transactions.deletedAt));
    expect(adopted).toHaveLength(2);
    expect(adopted.map((row) => row.id).sort()).toEqual(paymentIds.sort());
    expect(adopted.map((row) => row.recurringRuleId).sort()).toEqual(
      recurringRuleIds.sort(),
    );
  });

  it("adds no occurrence next to the Transaction when the schedule changes", async () => {
    const paymentId = await recordPayment("2026-01-30");
    const recurringRuleId = await createRecurringRule({}, now);

    await push(
      "upsertRecurringRule",
      { id: recurringRuleId, nonBusinessDay: "next" },
      new Date("2026-01-30T12:00:00Z"),
    );
    await push(
      "upsertRecurringRule",
      { id: recurringRuleId, nonBusinessDay: "stay" },
      new Date("2026-01-30T12:00:00Z"),
    );

    expect(await recurringRuleTransactions(recurringRuleId)).toEqual([
      { id: paymentId, date: "2026-01-30", status: "posted" },
    ]);
  });
});
