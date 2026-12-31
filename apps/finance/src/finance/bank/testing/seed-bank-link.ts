import { bankLinkRepository } from "../../db/repositories/bank-link-repository.ts";
import { bankLinks, categories, providerKeys } from "../../db/schema.ts";
import type { SeededHousehold } from "../../db/testing/seed-test-household.ts";
import type { FinanceDb } from "../../db/types.ts";
import { nameBasedUuid } from "../../ids/name-based-uuid.ts";
import { runServerWrite } from "../../sync/run-server-write.ts";
import { credentialCipher } from "../credential-cipher.ts";
import type {
  ProviderAccount,
  ProviderTransaction,
} from "../lunchflow/types.ts";

/** Adds the system "Uncategorised" pair that `createHousehold` makes and the test seed does not. */
export async function seedUncategorised(db: FinanceDb, home: SeededHousehold) {
  const ids = {
    expense: nameBasedUuid(`test:${home.householdId}:uncategorised:expense`),
    income: nameBasedUuid(`test:${home.householdId}:uncategorised:income`),
  };
  await db.insert(categories).values([
    {
      id: ids.expense,
      householdId: home.householdId,
      kind: "expense",
      name: "Uncategorised",
      isSystem: true,
      version: 0,
    },
    {
      id: ids.income,
      householdId: home.householdId,
      kind: "income",
      name: "Uncategorised",
      isSystem: true,
      version: 0,
    },
  ]);
  return ids;
}

/** A Bank link of `accountId` to `providerAccountId`, at version 0, never synced. */
export async function seedBankLink(
  db: FinanceDb,
  home: SeededHousehold,
  link: {
    accountId: string;
    providerAccountId: string;
    signMultiplier?: number;
  },
) {
  const providerKeyId = nameBasedUuid(`test:${home.householdId}:connection`);
  await db
    .insert(providerKeys)
    .values({
      id: providerKeyId,
      householdId: home.householdId,
      label: "Lunch Flow",
      version: 0,
    })
    .onConflictDoNothing();
  const id = nameBasedUuid(`test:${home.householdId}:link:${link.accountId}`);
  await db.insert(bankLinks).values({
    id,
    householdId: home.householdId,
    providerKeyId,
    accountId: link.accountId,
    providerAccountId: link.providerAccountId,
    currency: "GBP",
    signMultiplier: link.signMultiplier ?? 1,
    version: 0,
  });
  return id;
}

/** Stores `apiKey`, sealed with `key`, on the Household's Lunch Flow provider key. */
export async function seedCredential(
  db: FinanceDb,
  home: SeededHousehold,
  apiKey: string,
  key: Uint8Array,
) {
  await runServerWrite(db, home.householdId, new Date(), (context) =>
    bankLinkRepository.saveCredential(
      context.scope,
      nameBasedUuid(`test:${home.householdId}:connection`),
      {
        sealed: credentialCipher.seal(apiKey, key, home.householdId),
        lastFour: apiKey.slice(-4),
        savedAt: new Date(),
      },
    ),
  );
}

export function providerAccount(
  id: string,
  overrides: Partial<ProviderAccount> = {},
): ProviderAccount {
  return {
    id,
    bankLoginId: "c1",
    name: id,
    institution: "Example Bank",
    institutionLogo: null,
    provider: "gocardless",
    currency: "GBP",
    status: "ACTIVE",
    lastRefreshedAt: null,
    ...overrides,
  };
}

export function providerRow(
  id: string,
  date: string,
  amountMinor: number,
  description: string,
): ProviderTransaction {
  return {
    id,
    date,
    amountMinor,
    currency: "GBP",
    merchant: "",
    description,
    raw: {},
  };
}
