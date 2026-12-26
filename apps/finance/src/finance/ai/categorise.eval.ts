import { describe, expect, it } from "vitest";
import {
  categoriseFixture,
  type EvalCase,
  type LabelCase,
} from "./eval/categorise-fixture.ts";
import { meterFinanceModel } from "./eval/meter-finance-model.ts";
import { sameNamedAccountsFixture } from "./eval/same-named-accounts-fixture.ts";
import { labelBankTransactions } from "./label-bank-transactions.ts";

const {
  context,
  categoryPaths,
  withPast,
  withInstruction,
  cardPurchaseAfterDueDay,
  kindCases,
} = categoriseFixture;
const tagNames = new Map(context.tags.map((tag) => [tag.id, tag.name]));

/** Asks Jev for the label of the case's bank transaction alone, with the case's past Transactions. */
async function labelOf(evalCase: LabelCase) {
  const results = await labelBankTransactions(
    meterFinanceModel().model,
    context,
    [evalCase.row],
    () => Promise.resolve(evalCase.past),
  );
  const result = results.get(evalCase.row.ref);
  if (!result?.ok) throw new Error(result?.problem ?? "No result");
  return result.label;
}

async function categoryAndTagsOf(evalCase: EvalCase) {
  const label = await labelOf(evalCase);
  return {
    labels: {
      category: categoryPaths.get(label.categoryId ?? "") ?? label.kind,
      tags: label.tagIds.map((tagId) => tagNames.get(tagId)),
    },
    reason: label.reason,
  };
}

describe("Finance labelling (real model)", () => {
  it("gives a bank transaction the category and tags of its similar past Transactions", async () => {
    const { labels, reason } = await categoryAndTagsOf(withPast);

    expect(labels, reason).toEqual({
      category: withPast.category,
      tags: withPast.tags,
    });
  });

  it("gives a bank transaction with no past Transactions the category and tags its instruction says", async () => {
    const { labels, reason } = await categoryAndTagsOf(withInstruction);

    expect(labels, reason).toEqual({
      category: withInstruction.category,
      tags: withInstruction.tags,
    });
  });

  it("is sure that a large card purchase after the payment due day is an expense like its past Transactions", async () => {
    const label = await labelOf(cardPurchaseAfterDueDay);

    expect(label.kind).toBe("expense");
    expect(label.reason).not.toMatch(/Unsure of the kind/);
  });

  it.each(kindCases)(
    "gives the bank transaction $row.ref its kind",
    async (evalCase) => {
      const label = await labelOf(evalCase);

      const transfer =
        label.transfer?.type === "account" ? label.transfer.accountId : null;

      expect({ kind: label.kind, transfer }, label.reason).toEqual({
        kind: evalCase.kind,
        transfer: evalCase.transferAccountId ?? null,
      });
    },
  );

  it("keeps a transfer between one member's accounts when another member's accounts have the same names", async () => {
    const { rows, search } = sameNamedAccountsFixture;
    const accounts = new Map(
      sameNamedAccountsFixture.context.accounts.map((each) => [each.id, each]),
    );
    const accountOf = new Map(rows.map((row) => [row.ref, row.accountId]));

    const results = await labelBankTransactions(
      meterFinanceModel().model,
      sameNamedAccountsFixture.context,
      rows,
      search,
    );

    const crossed = rows.flatMap((row) => {
      const result = results.get(row.ref);
      const transfer = result?.ok ? result.label.transfer : null;
      const otherId =
        transfer?.type === "pair"
          ? accountOf.get(transfer.ref)
          : transfer?.type === "account"
            ? transfer.accountId
            : undefined;
      const other = accounts.get(otherId ?? "");
      const own = accounts.get(row.accountId);
      return other?.ownerMemberId === own?.ownerMemberId
        ? []
        : [`${row.ref}: ${result?.ok ? result.label.reason : "no label"}`];
    });
    expect(crossed).toEqual([]);
  });
});
