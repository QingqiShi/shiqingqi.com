import type {
  FoundTransaction,
  TransactionSearch,
} from "../../db/repositories/transaction-search-repository.ts";
import { nameBasedUuid } from "../../ids/name-based-uuid.ts";
import type { LabellingContext, RowToLabel } from "../types.ts";

/**
 * An invented Household whose two Members have accounts with the same names at
 * the same bank. The bank rounds each payment up and moves the difference to the
 * payer's own Round-up account, with the same bank text on every side.
 */
const id = (key: string) => nameBasedUuid(`eval:same-named:${key}`);

const BANK_TEXT = "Round-up";

const owners = ["Alex", "Sam"] as const;
type Owner = (typeof owners)[number];

const current = (owner: Owner) => id(`account:${owner}:Current`);
const roundUp = (owner: Owner) => id(`account:${owner}:Round-up`);

const accounts: LabellingContext["accounts"] = owners.flatMap((owner) =>
  (["Current", "Round-up", "Saving"] as const).map((name) => ({
    id: id(`account:${owner}:${name}`),
    name: `Harbour ${name}`,
    institution: "Harbour",
    kind: "cash" as const,
    currency: "GBP",
    ownerMemberId: id(`member:${owner}`),
    linked: true,
    closed: false,
    isSystem: false,
    defaultPaymentAccountId: null,
    paymentDueDay: null,
  })),
);

const context: LabellingContext = {
  baseCurrency: "GBP",
  instructions: "",
  accounts,
  categories: [
    {
      id: id("category:Food"),
      parentId: null,
      kind: "expense",
      name: "Food",
      isSystem: false,
      usualPayees: [],
    },
    {
      id: id("category:Interest"),
      parentId: null,
      kind: "income",
      name: "Interest",
      isSystem: false,
      usualPayees: [],
    },
  ],
  tags: [],
  members: owners.map((name) => ({ id: id(`member:${name}`), name })),
  payees: [],
};

/** Newest first. Sam's fill the newest places, as on a day when Sam made most of the payments. */
const past: FoundTransaction[] = [
  ...Array.from({ length: 9 }, (_, index) => ["Sam", index] as const),
  ...Array.from({ length: 3 }, (_, index) => ["Alex", index] as const),
].map(([owner, index]) => {
  const amountMinor = 13 + index * 7;
  const entry = (accountId: string, name: string, amount: number) => ({
    accountId,
    accountName: `Harbour ${name}`,
    amountMinor: amount,
    currency: "GBP",
  });
  return {
    id: id(`past:${owner}:${String(index)}`),
    date: owner === "Sam" ? "2026-03-09" : "2026-03-07",
    kind: "transfer",
    labelledBy: owner === "Sam" ? "ai" : "member",
    entries: [
      entry(current(owner), "Current", -amountMinor),
      entry(roundUp(owner), "Round-up", amountMinor),
    ],
    bankTexts: [`${BANK_TEXT} | ${BANK_TEXT}`, `${BANK_TEXT} | ${BANK_TEXT}`],
    payeeId: null,
    payeeName: null,
    categoryId: null,
    tagNames: [],
    memberName: owner,
    note: BANK_TEXT,
  };
});

/** Answers as the repository does: the newest Transactions, on one account when the search names it. */
function search({ accountId, limit }: TransactionSearch) {
  return Promise.resolve(
    past
      .filter(
        (each) =>
          accountId === undefined ||
          each.entries.some((entry) => entry.accountId === accountId),
      )
      .slice(0, limit),
  );
}

/**
 * Alex and Sam have a round-up of the same amount. Of the smallest ones, only one
 * side has arrived, as when the bank sends the two accounts at different times.
 */
const roundUps: { owner: Owner; amountMinor: number; only?: "out" | "in" }[] = [
  { owner: "Alex", amountMinor: 81 },
  { owner: "Alex", amountMinor: 54 },
  { owner: "Alex", amountMinor: 70 },
  { owner: "Sam", amountMinor: 34 },
  { owner: "Sam", amountMinor: 70 },
  { owner: "Sam", amountMinor: 26 },
  { owner: "Alex", amountMinor: 11, only: "out" },
  { owner: "Alex", amountMinor: 12, only: "in" },
  { owner: "Sam", amountMinor: 13, only: "out" },
  { owner: "Sam", amountMinor: 14, only: "in" },
];

const rows: RowToLabel[] = roundUps.flatMap(({ owner, amountMinor, only }) =>
  [
    { side: "out", accountId: current(owner), amountMinor: -amountMinor },
    { side: "in", accountId: roundUp(owner), amountMinor },
  ]
    .filter(({ side }) => only === undefined || side === only)
    .map(({ side, ...row }) => ({
      ...row,
      ref: `${owner} ${String(amountMinor)} ${side}`,
      date: "2026-03-10",
      merchant: BANK_TEXT,
      description: BANK_TEXT,
    })),
);

export const sameNamedAccountsFixture = { context, rows, search };
