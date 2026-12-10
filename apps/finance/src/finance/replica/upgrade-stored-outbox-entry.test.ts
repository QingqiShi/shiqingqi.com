import { describe, expect, it } from "vitest";
import { z } from "zod";
import type { OutboxEntry } from "./types.ts";
import { upgradeStoredOutboxEntry } from "./upgrade-stored-outbox-entry.ts";

const ID = "00000000-0000-4000-8000-000000000001";
const ACCOUNT_ID = "00000000-0000-4000-8000-000000000002";
const RULE_ID = "00000000-0000-4000-8000-000000000003";

function storedEntry(mutation: object): OutboxEntry {
  return z
    .custom<OutboxEntry>()
    .parse({ mutation, seq: 1, createdAt: "2026-01-01T00:00:00.000Z" });
}

describe("upgradeStoredOutboxEntry", () => {
  it("renames a stored upsertRule to upsertRecurringRule and keeps its arguments", () => {
    const upgraded = upgradeStoredOutboxEntry(
      storedEntry({
        id: ID,
        name: "upsertRule",
        args: { id: RULE_ID, paused: true },
      }),
    );
    expect(upgraded.mutation).toEqual({
      id: ID,
      name: "upsertRecurringRule",
      args: { id: RULE_ID, paused: true },
    });
  });

  it("moves ruleId to recurringRuleId on a stored createTransaction", () => {
    const upgraded = upgradeStoredOutboxEntry(
      storedEntry({
        id: ID,
        name: "createTransaction",
        args: {
          id: ID,
          kind: "expense",
          date: "2026-01-01",
          ruleId: RULE_ID,
          entries: [{ id: ID, accountId: ACCOUNT_ID, amountMinor: 100 }],
        },
      }),
    );
    expect(upgraded.mutation).toMatchObject({
      name: "createTransaction",
      args: { recurringRuleId: RULE_ID },
    });
    expect(upgraded.mutation.args).not.toHaveProperty("ruleId");
  });

  it("leaves an entry in today's names as it is", () => {
    const stored = storedEntry({
      id: ID,
      name: "deleteTransaction",
      args: { id: ID },
    });
    expect(upgradeStoredOutboxEntry(stored)).toBe(stored);
  });
});
