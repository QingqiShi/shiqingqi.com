import { describe, expect, it } from "vitest";
import type { FoundTransaction } from "../db/repositories/transaction-search-repository.ts";
import { labelBankTransactions } from "./label-bank-transactions.ts";
import { pairLabel } from "./row-questions.ts";
import {
  createFailingLabellingModel,
  createLabellingModel,
  offeredLabels,
  type ModelAnswer,
} from "./testing/create-labelling-model.ts";
import type { LabellingContext, RowToLabel } from "./types.ts";

const ids = {
  current: "00000000-0000-4000-8000-0000000000a1",
  savings: "00000000-0000-4000-8000-0000000000a2",
  loan: "00000000-0000-4000-8000-0000000000a3",
  inTransit: "00000000-0000-4000-8000-0000000000a4",
  food: "00000000-0000-4000-8000-0000000000c1",
  groceries: "00000000-0000-4000-8000-0000000000c2",
  salary: "00000000-0000-4000-8000-0000000000c3",
  tag: "00000000-0000-4000-8000-0000000000d1",
  member: "00000000-0000-4000-8000-0000000000e1",
  partner: "00000000-0000-4000-8000-0000000000e2",
  payee: "00000000-0000-4000-8000-0000000000f1",
};

const account = {
  institution: "",
  ownerMemberId: null,
  linked: true,
  closed: false,
  isSystem: false,
  defaultPaymentAccountId: null,
  paymentDueDay: null,
};

const context: LabellingContext = {
  baseCurrency: "GBP",
  instructions: "Payments to J SMITH are rent.",
  accounts: [
    {
      ...account,
      id: ids.current,
      name: "Current",
      kind: "cash",
      currency: "GBP",
    },
    {
      ...account,
      id: ids.savings,
      name: "Savings",
      kind: "cash",
      currency: "GBP",
    },
    {
      ...account,
      id: ids.loan,
      name: "Mortgage",
      kind: "loan",
      currency: "GBP",
    },
    {
      ...account,
      id: ids.inTransit,
      name: "In transit",
      kind: "cash",
      currency: "GBP",
      isSystem: true,
    },
  ],
  categories: [
    {
      id: ids.food,
      parentId: null,
      kind: "expense",
      name: "Food",
      isSystem: false,
      usualPayees: [],
    },
    {
      id: ids.groceries,
      parentId: ids.food,
      kind: "expense",
      name: "Groceries",
      isSystem: false,
      usualPayees: ["Tesco"],
    },
    {
      id: ids.salary,
      parentId: null,
      kind: "income",
      name: "Salary",
      isSystem: false,
      usualPayees: [],
    },
  ],
  tags: [{ id: ids.tag, name: "Train" }],
  members: [
    { id: ids.member, name: "Alex" },
    { id: ids.partner, name: "Sam" },
  ],
  payees: [{ id: ids.payee, name: "Tesco", defaultCategoryId: ids.groceries }],
};

function row(
  ref: string,
  amountMinor: number,
  description: string,
  accountId = ids.current,
): RowToLabel {
  return {
    ref,
    date: "2026-10-05",
    amountMinor,
    accountId,
    merchant: "",
    description,
  };
}

function requestFor(
  model: ReturnType<typeof createLabellingModel>,
  description: string,
) {
  const request = model.requests.find(
    (each) => each.state.bank_transaction.description === description,
  );
  if (!request) throw new Error(`No request for ${description}`);
  return request;
}

function labelsOf(
  answers: Record<string, ModelAnswer | null>,
  rows: readonly RowToLabel[],
) {
  const model = createLabellingModel(
    (prompt) => answers[prompt.description] ?? null,
  );
  return {
    model,
    results: labelBankTransactions(model, context, rows, noSearch),
  };
}

const noSearch = () => Promise.resolve([]);

/** Alex and Sam each have a Current and a Round-up account. */
const sameNames: LabellingContext = {
  ...context,
  accounts: [ids.member, ids.partner].flatMap((owner) =>
    ["Current", "Round-up"].map((name) => ({
      ...account,
      id: `${owner} ${name}`,
      name,
      kind: "cash",
      currency: "GBP",
      ownerMemberId: owner,
    })),
  ),
};

describe("labelBankTransactions", () => {
  it("reads a transfer to a known account, to the other side in the batch, or to an unknown account", async () => {
    const rows = [
      row("1", -5_000, "TO SAVINGS"),
      row("2", -7_000, "PAIR OUT"),
      row("3", 7_000, "PAIR IN", ids.savings),
      row("4", -9_000, "SOMEWHERE"),
    ];
    const { model, results } = labelsOf(
      {
        "TO SAVINGS": { kind: "transfer", transfer: "Savings" },
        "PAIR OUT": {
          kind: "transfer",
          transfer: pairLabel("Savings", "2026-10-05"),
        },
        "PAIR IN": { kind: "transfer", transfer: "Current" },
        SOMEWHERE: { kind: "transfer", transfer: "unknown" },
      },
      rows,
    );

    const labelled = await results;
    const transfers = rows.map(({ ref }) => {
      const result = labelled.get(ref);
      return result?.ok ? result.label.transfer : result?.problem;
    });
    expect(transfers).toEqual([
      { type: "account", accountId: ids.savings },
      { type: "pair", ref: "3" },
      { type: "pair", ref: "2" },
      { type: "unknown" },
    ]);
    const offered = offeredLabels(
      requestFor(model, "PAIR OUT").questions.transfer,
    );
    expect(offered).toEqual([
      "bank transaction on Savings, 2026-10-05",
      "Savings",
      "Mortgage",
      "unknown account",
    ]);
  });

  it("tells one member's accounts from another member's accounts with the same names", async () => {
    const pastRoundUp = (owner: string, date: string): FoundTransaction => ({
      id: `${owner} ${date}`,
      date,
      kind: "transfer",
      entries: [
        { name: "Current", amountMinor: -10 },
        { name: "Round-up", amountMinor: 10 },
      ].map(({ name, amountMinor }) => ({
        accountId: `${owner} ${name}`,
        accountName: name,
        amountMinor,
        currency: "GBP",
      })),
      bankTexts: ["Round-up"],
      labelledBy: "ai",
      payeeId: null,
      payeeName: null,
      categoryId: null,
      tagNames: [],
      memberName: null,
      note: "",
    });
    const model = createLabellingModel(() => ({
      kind: "transfer",
      transfer: "Sam · Round-up",
    }));

    const results = await labelBankTransactions(
      model,
      sameNames,
      [row("1", -10, "ROUND-UP", `${ids.partner} Current`)],
      () =>
        Promise.resolve([
          pastRoundUp(ids.member, "2026-10-04"),
          pastRoundUp(ids.partner, "2026-10-01"),
        ]),
    );

    expect(results.get("1")).toMatchObject({
      label: {
        transfer: { type: "account", accountId: `${ids.partner} Round-up` },
      },
    });
    expect(
      requestFor(model, "ROUND-UP").state
        .past_transactions_with_similar_bank_text,
    ).toMatchObject([
      { entries: ["Alex · Current: -0.10 GBP", "Alex · Round-up: 0.10 GBP"] },
      { entries: ["Sam · Current: -0.10 GBP", "Sam · Round-up: 0.10 GBP"] },
    ]);
  });

  it("pairs the two sides on one member's accounts when Jev names another member's account", async () => {
    const out = row("out", -10, "ROUND-UP", `${ids.partner} Current`);
    const own = row("own", 10, "ROUND-UP", `${ids.partner} Round-up`);
    const other = row("other", 10, "ROUND-UP", `${ids.member} Round-up`);
    const unrelated = { ...own, description: "INTEREST" };
    const transferOf = async (rows: RowToLabel[]) => {
      const results = await labelBankTransactions(
        createLabellingModel(() => ({
          kind: "transfer",
          transfer: "Alex · Round-up",
        })),
        sameNames,
        rows,
        noSearch,
      );
      const result = results.get("out");
      return result?.ok ? result.label.transfer : result?.problem;
    };

    expect(await transferOf([out, own])).toEqual({ type: "pair", ref: "own" });
    expect(await transferOf([out, own, other])).toEqual({
      type: "pair",
      ref: "other",
    });
    expect(await transferOf([out, unrelated])).toEqual({
      type: "account",
      accountId: `${ids.member} Round-up`,
    });
  });

  it("puts a row in Review, with what Jev was unsure of, when an answer it uses is unlikely", async () => {
    const { results } = labelsOf(
      {
        "ODD SHOP": { category: "Groceries", payee: "Odd", probability: 0.4 },
      },
      [row("1", -100, "ODD SHOP")],
    );

    const result = (await results).get("1");
    expect(result).toMatchObject({ ok: true, label: { needsReview: true } });
    expect(result?.ok && result.label.reason).toMatch(
      /^Unsure of the kind: expense 40%, transfer 60%; Unsure of the category: Food > Groceries 40%, Food 60%/,
    );
  });

  it("returns a problem for an answer it cannot read, and throws when the request fails", async () => {
    const { results } = labelsOf({}, [row("1", -100, "SILENT")]);

    expect((await results).get("1")).toEqual({
      ok: false,
      problem: "Unknown kind answer",
    });
    await expect(
      labelBankTransactions(
        createFailingLabellingModel(),
        context,
        [row("1", -100, "X")],
        noSearch,
      ),
    ).rejects.toThrow();
  });
});
