import { runTransaction } from "@tuja/server-db/run-transaction";
import { desc, eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { requirePm } from "../agents/require-pm.ts";
import {
  ServerError,
  optionalText,
  requireDay,
  requireText,
} from "../server-error.ts";
import type { Agent } from "../types.ts";
import {
  investmentViews,
  type InvestmentView,
  type ViewSignal,
  type ViewStep,
} from "./decisions-schema.ts";
import { requireAfter } from "./require-after.ts";
import { riskKey } from "./risk-key.ts";

export interface ViewInput {
  name: string;
  title: string;
  status: InvestmentView["status"];
  claim: string;
  marketBelieves: string;
  chain: ViewStep[];
  weakestLink: { step: number; why: string };
  signals: ViewSignal[];
  checkOn: string;
  confidence: number;
  counterCase?: string;
  counterAnswer?: string;
  dropReason?: string;
}

/**
 * The checks of a view. A held view's dates must be after today, so that
 * each signal and the claim can still be checked; a dropped view keeps the
 * dates it had.
 */
function readView(input: ViewInput, today: string) {
  const name = riskKey(input.name);
  if (name === "") {
    throw new ServerError(400, "empty_text", "Give a name: it is empty.");
  }
  const held = input.status === "held";
  const date = (value: string, label: string) =>
    held ? requireAfter(value, today, label) : requireDay(value, label);
  if (input.chain.length < 2 || input.chain.length > 8) {
    throw new ServerError(
      400,
      "chain_length",
      "Give the chain as two to eight steps, in the order that one causes the next.",
    );
  }
  const chain = input.chain.map((link, index) => ({
    step: requireText(link.step, `step ${String(index + 1)} of the chain`),
    evidence: requireText(
      link.evidence,
      `evidence for step ${String(index + 1)} of the chain`,
    ),
    kind: link.kind,
  }));
  const { step } = input.weakestLink;
  if (!Number.isInteger(step) || step < 1 || step > chain.length) {
    throw new ServerError(
      400,
      "weakest_link_step",
      `weakestLink.step is the position of a step in the chain, from 1 to ${String(chain.length)}, not ${String(step)}.`,
    );
  }
  if (input.signals.length < 1 || input.signals.length > 3) {
    throw new ServerError(
      400,
      "signals_count",
      "Give one to three signals, each with the date to check it.",
    );
  }
  const signals = input.signals.map((item, index) => ({
    signal: requireText(item.signal, `signal ${String(index + 1)}`),
    checkBy: date(item.checkBy, `checkBy date of signal ${String(index + 1)}`),
  }));
  if (
    !Number.isFinite(input.confidence) ||
    input.confidence < 0 ||
    input.confidence > 1
  ) {
    throw new ServerError(
      400,
      "invalid_confidence",
      "confidence is the probability that the claim comes true: a number from 0 to 1.",
    );
  }
  const counterCase = optionalText(input.counterCase);
  const counterAnswer = optionalText(input.counterAnswer);
  if (held && (counterCase === null || counterAnswer === null)) {
    throw new ServerError(
      400,
      "no_counter_case",
      "A held view needs counterCase, the strongest case against it, and counterAnswer, your answer to it.",
    );
  }
  const dropReason = optionalText(input.dropReason);
  if (!held && dropReason === null) {
    throw new ServerError(
      400,
      "no_drop_reason",
      "A dropped view needs a dropReason: why you no longer hold it.",
    );
  }
  if (held && dropReason !== null) {
    throw new ServerError(
      400,
      "drop_reason_without_drop",
      "Only a dropped view has a dropReason. This view's status is held.",
    );
  }
  return {
    name,
    title: requireText(input.title, "title"),
    status: input.status,
    claim: requireText(input.claim, "claim"),
    marketBelieves: requireText(input.marketBelieves, "marketBelieves"),
    chain,
    weakestLink: {
      step,
      why: requireText(input.weakestLink.why, "weakestLink.why"),
    },
    signals,
    checkOn: date(input.checkOn, "checkOn date"),
    confidence: input.confidence,
    counterCase,
    counterAnswer,
    dropReason,
  };
}

/** Stores a new version of a view, which becomes its current version. */
export async function writeView(
  db: FundDb,
  {
    writer,
    teamSessionId,
    input,
    today,
    now,
  }: {
    writer: Pick<Agent, "id" | "role">;
    teamSessionId: string | null;
    input: ViewInput;
    today: string;
    now: Date;
  },
): Promise<InvestmentView> {
  requirePm(writer, "write a view");
  const record = readView(input, today);
  return runTransaction(db, async (tx) => {
    const last = (
      await tx
        .select({ version: investmentViews.version })
        .from(investmentViews)
        .where(eq(investmentViews.name, record.name))
        .orderBy(desc(investmentViews.version))
        .limit(1)
    ).at(0);
    const [row] = await tx
      .insert(investmentViews)
      .values({
        ...record,
        version: (last?.version ?? 0) + 1,
        writtenAt: now,
        teamSessionId,
        writtenBy: writer.id,
      })
      .returning();
    return row;
  });
}
