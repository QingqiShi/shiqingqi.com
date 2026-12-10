import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FinanceSession } from "../auth/types.ts";
import { seedBankLink } from "../bank/testing/seed-bank-link.ts";
import { householdRepository } from "../db/repositories/household-repository.ts";
import { bankTransactions, transactions } from "../db/schema.ts";
import { createTestDb, type TestDb } from "../db/testing/create-test-db.ts";
import {
  seedTestHousehold,
  type SeededHousehold,
} from "../db/testing/seed-test-household.ts";
import { withHousehold } from "../db/with-household.ts";
import {
  makeInstructionChangeHandler,
  type InstructionChangeHandlerDependencies,
} from "./make-instruction-change-handler.ts";
import { createInstructionChangeModel } from "./testing/create-instruction-change-model.ts";
import type { NamedLabels, InstructionChangeRequest } from "./types.ts";

const ORIGIN = "https://qingqi.dev";
const INSTRUCTIONS = "Payments to J SMITH are rent.\nTesco is groceries.";

let db: TestDb;
let home: SeededHousehold;
let session: FinanceSession | null;
let model: ReturnType<typeof createInstructionChangeModel> | null;
let transactionId: string;

beforeEach(async () => {
  db = await createTestDb();
  home = await seedTestHousehold(db);
  session = {
    sessionId: randomUUID(),
    userId: randomUUID(),
    householdId: home.householdId,
    memberId: home.partnerId,
    role: "member",
    readOnly: false,
  };
  model = createInstructionChangeModel({
    replaces: null,
    line: "TFL TRAVEL CH is the commute: Transport, tag Tube.",
  });
  await withHousehold(db, home.householdId, (scope) =>
    householdRepository.update(scope, { aiInstructions: INSTRUCTIONS }),
  );
  const linkId = await seedBankLink(db, home, {
    accountId: home.currentId,
    providerAccountId: "acc-current",
  });
  transactionId = randomUUID();
  await db.insert(transactions).values({
    id: transactionId,
    householdId: home.householdId,
    kind: "expense",
    date: "2026-10-09",
    categoryId: home.groceriesId,
    labelledBy: "member",
    aiReason: "TfL sells snacks at stations",
    source: "bank",
    version: 0,
  });
  await db.insert(bankTransactions).values({
    id: randomUUID(),
    householdId: home.householdId,
    linkId,
    providerTxId: "t1",
    date: "2026-10-09",
    amountMinor: -280,
    currency: "GBP",
    merchant: "TFL TRAVEL CH",
    description: "TFL.GOV.UK/CP",
    raw: {},
    state: "matched",
    transactionId,
    version: 0,
  });
});

afterEach(async () => {
  await db.close();
});

const aiLabels: NamedLabels = {
  kind: "expense",
  category: "Food > Groceries",
  payee: "TfL",
  tags: [],
  member: null,
  accounts: ["Current"],
};

const body = (): InstructionChangeRequest => ({
  transactionId,
  ai: aiLabels,
  member: { ...aiLabels, category: "Transport", tags: ["Tube"] },
});

function requestInstructionChange(
  input: unknown,
  origin = ORIGIN,
  overrides: Partial<InstructionChangeHandlerDependencies> = {},
) {
  const handler = makeInstructionChangeHandler({
    isConfigured: () => true,
    getDb: () => db,
    getSession: () => Promise.resolve(session),
    getModel: () => model,
    ...overrides,
  });
  return handler(
    new Request(`${ORIGIN}/api/ai/instruction-change`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: origin },
      body: JSON.stringify(input),
    }),
  );
}

describe("makeInstructionChangeHandler", () => {
  it("keeps a changed line only when it is a line of the instructions", async () => {
    model = createInstructionChangeModel({
      replaces: "  Tesco is groceries. ",
      line: "Tesco is groceries, but TESCO MOBILE is the phone bill.",
    });
    expect(await (await requestInstructionChange(body())).json()).toEqual({
      replaces: "Tesco is groceries.",
      line: "Tesco is groceries, but TESCO MOBILE is the phone bill.",
    });

    model = createInstructionChangeModel({
      replaces: "A line nobody wrote",
      line: "TfL is\ntransport.",
    });
    expect(await (await requestInstructionChange(body())).json()).toEqual({
      replaces: null,
      line: "TfL is transport.",
    });
  });

  it("guards the origin, the session, the body, the model and the rate limit", async () => {
    expect(
      (await requestInstructionChange(body(), "https://evil.example")).status,
    ).toBe(403);
    expect(
      (await requestInstructionChange({ ...body(), ai: { kind: "loan" } }))
        .status,
    ).toBe(400);
    const buckets: string[] = [];
    const limited = await requestInstructionChange(body(), ORIGIN, {
      limitRequest: (bucket) => {
        buckets.push(bucket);
        return Promise.resolve({ success: false, reset: 0 });
      },
    });
    expect(limited.status).toBe(429);
    expect(buckets).toEqual(["ai-instruction-change"]);
    model = null;
    expect((await requestInstructionChange(body())).status).toBe(503);
    session = null;
    expect((await requestInstructionChange(body())).status).toBe(401);
  });
});
