import { runTransaction } from "@tuja/server-db/run-transaction";
import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import {
  dataCorrections,
  instruments,
  journalEntries,
} from "../fund-schema.ts";
import { journalText } from "../journal/journal-text.ts";
import type { ReportLanguage } from "../journal/say-in.ts";
import { addDays } from "../ledger/add-days.ts";
import { getBars } from "../market/get-bars.ts";
import { getDividends } from "../market/get-dividends.ts";
import { getSplits } from "../market/get-splits.ts";
import type { DataCorrection } from "../types.ts";
import { CorrectionError } from "./correction-error.ts";
import {
  CORRECTION_FIELDS,
  isBarField,
  type CorrectionKind,
  type FieldCorrection,
  type JsonValue,
} from "./correction-fields.ts";

export interface CorrectDataInput {
  kind: CorrectionKind;
  symbol: string;
  /** The bar date, the ex-date or the split date. */
  date: string;
  /** Such as `close`. */
  field: string;
  value: JsonValue;
  basis: string;
  /** The seat that makes the correction. */
  author: string;
  meetingId?: string | null;
  language?: ReportLanguage;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function display(value: JsonValue): string {
  return value === null ? "—" : JSON.stringify(value);
}

/** The value a reader of the row sees without the correction; null when there is no row. */
function rawSeen(
  row: { source: string | null; corrections: FieldCorrection[] } | undefined,
  field: string,
  value: number,
): JsonValue {
  if (!row) return null;
  const earlier = row.corrections.find((c) => c.field === field);
  if (earlier) return earlier.raw;
  return row.source === null ? null : value;
}

function checkNumber(
  kind: CorrectionKind,
  field: string,
  value: JsonValue,
): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new CorrectionError(
      "invalid_value",
      `The value of ${kind} field ${field} must be a number.`,
    );
  }
  if (field === "volume") {
    if (!Number.isInteger(value) || value < 0) {
      throw new CorrectionError(
        "invalid_value",
        "A volume must be a whole number of 0 or more.",
      );
    }
  } else if (kind === "dividend" ? value < 0 : value <= 0) {
    throw new CorrectionError(
      "invalid_value",
      kind === "dividend"
        ? "A dividend amount must be 0 or more."
        : `The value of ${kind} field ${field} must be above 0.`,
    );
  }
  return value;
}

async function rawValueOf(
  db: FundDb,
  { kind, symbol, date, field, value }: CorrectDataInput,
): Promise<JsonValue> {
  const range = { from: date, before: addDays(date, 1) };
  const fields = CORRECTION_FIELDS[kind];
  if (!fields.includes(field)) {
    throw new CorrectionError(
      "unknown_field",
      `A ${kind} has no field ${field}. Its fields are ${fields.join(", ")}.`,
    );
  }
  const number = checkNumber(kind, field, value);
  if (kind === "bar") {
    const bar = (await getBars(db, [symbol], range)).get(symbol)?.[0];
    return rawSeen(
      bar,
      field,
      bar !== undefined && isBarField(field) ? bar[field] : number,
    );
  }
  if (kind === "dividend") {
    const dividend = (await getDividends(db, [symbol], range)).at(0);
    return rawSeen(dividend, field, dividend?.amount ?? number);
  }
  const split = (await getSplits(db, [symbol], { before: range.before })).find(
    (s) => s.date === date,
  );
  return rawSeen(
    split,
    field,
    field === "numerator"
      ? (split?.numerator ?? number)
      : (split?.denominator ?? number),
  );
}

/**
 * Records a seat's correction of one raw value. The raw row stays; every
 * reader applies the correction at once. It refuses a field that the kind
 * does not have and a value of the wrong type.
 */
export async function correctData(
  db: FundDb,
  input: CorrectDataInput,
): Promise<DataCorrection> {
  const { kind, symbol, date, field, value, author, language = "zh" } = input;
  const basis = input.basis.trim();
  if (basis === "") {
    throw new CorrectionError(
      "empty_basis",
      "Say what the correction is based on: a basis is required.",
    );
  }
  if (!DATE.test(date) || Number.isNaN(Date.parse(date))) {
    throw new CorrectionError(
      "invalid_date",
      `${date} is not a YYYY-MM-DD date.`,
    );
  }
  const instrument = (
    await db
      .select({ symbol: instruments.symbol })
      .from(instruments)
      .where(eq(instruments.symbol, symbol))
  ).at(0);
  if (!instrument) {
    throw new CorrectionError(
      "unknown_symbol",
      `There is no instrument ${symbol}.`,
    );
  }
  const rawValue = await rawValueOf(db, input);
  const text = journalText(language);
  return runTransaction(db, async (tx) => {
    const [row] = await tx
      .insert(dataCorrections)
      .values({
        kind,
        symbol,
        date,
        field,
        rawValue,
        correctedValue: value,
        basis,
        author,
        meetingId: input.meetingId ?? null,
      })
      .returning();
    await tx.insert(journalEntries).values({
      meetingId: input.meetingId ?? null,
      date,
      symbol,
      kind: "correction",
      summary: text.correction(
        `${symbol} ${kind} ${date} ${field}`,
        display(rawValue),
        display(value),
      ),
      rationale: `${basis}\n\n— ${author}`,
    });
    return row;
  });
}
