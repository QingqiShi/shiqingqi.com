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
import { getCloses } from "../market/get-closes.ts";
import { getDividends } from "../market/get-dividends.ts";
import { getSplits } from "../market/get-splits.ts";
import { pricesForRead, pricesFromSource } from "../market/prices-for-read.ts";
import { sourceBars } from "../market/source-bars.ts";
import type { MarketProvider } from "../market/types.ts";
import type { UnstoredPrices } from "../market/unstored-rows.ts";
import { PlatformError } from "../platform-error.ts";
import type { DataCorrection, Instrument } from "../types.ts";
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
  /** Where a raw value that is not stored comes from. */
  provider: MarketProvider;
  now: Date;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function display(value: JsonValue): string {
  return value === null ? "—" : JSON.stringify(value);
}

type SeenRow = { corrections: FieldCorrection[] } & (
  { source: string | null } | { fromSource: boolean }
);

/** The value a reader of the row sees without the correction; null when there is no row, or only corrections give it. */
function rawSeen(
  row: SeenRow | undefined,
  field: string,
  value: number,
): JsonValue {
  if (!row) return null;
  const earlier = row.corrections.find((c) => c.field === field);
  if (earlier) return earlier.raw;
  const fromSource = "fromSource" in row ? row.fromSource : row.source !== null;
  return fromSource ? value : null;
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

function checkValue({ kind, field, value }: CorrectDataInput): number {
  const fields = CORRECTION_FIELDS[kind];
  if (!fields.includes(field)) {
    throw new CorrectionError(
      "unknown_field",
      `A ${kind} has no field ${field}. Its fields are ${fields.join(", ")}.`,
    );
  }
  return checkNumber(kind, field, value);
}

async function rawValueOf(
  db: FundDb,
  { kind, symbol, date, field }: CorrectDataInput,
  number: number,
  unstored: UnstoredPrices,
): Promise<JsonValue> {
  const range = { from: date, before: addDays(date, 1) };
  if (kind === "bar" && field === "close") {
    const close = (await getCloses(db, [symbol], range, unstored))
      .get(symbol)
      ?.at(0);
    return rawSeen(close, field, close?.close ?? number);
  }
  if (kind === "bar") {
    const bar = (await sourceBars(db, [symbol], range, unstored))
      .get(symbol)
      ?.at(0);
    return rawSeen(
      bar,
      field,
      bar !== undefined && isBarField(field) ? bar[field] : number,
    );
  }
  if (kind === "dividend") {
    const dividend = (await getDividends(db, [symbol], range, unstored)).at(0);
    return rawSeen(dividend, field, dividend?.amount ?? number);
  }
  const split = (
    await getSplits(db, [symbol], { before: range.before }, unstored)
  ).find((s) => s.date === date);
  return rawSeen(
    split,
    field,
    field === "numerator"
      ? (split?.numerator ?? number)
      : (split?.denominator ?? number),
  );
}

/** The instrument to add for a correction of a symbol that the fund has none of: the correction and its journal line name it. */
async function instrumentToAdd(
  db: FundDb,
  { symbol, provider }: CorrectDataInput,
): Promise<Instrument | null> {
  const known = (
    await db
      .select({ symbol: instruments.symbol })
      .from(instruments)
      .where(eq(instruments.symbol, symbol))
  ).at(0);
  if (known) return null;
  const profile = await provider.profile(symbol).catch((error: unknown) => {
    throw new PlatformError(
      502,
      "source_unavailable",
      `The market data source did not answer for ${symbol} (${error instanceof Error ? error.message : String(error)}), so the correction was not recorded. Try again in a moment.`,
    );
  });
  if (profile === null) {
    throw new CorrectionError(
      "unknown_symbol",
      `The market data source knows no symbol ${symbol}. Use the Yahoo form of a symbol, such as BRK-B.`,
    );
  }
  return { symbol, kind: "stock", ...profile };
}

/**
 * Records a seat's correction of one raw value. The raw row stays; every
 * reader applies the correction at once. It refuses a field that the kind
 * does not have and a value of the wrong type. The raw value of a field of
 * a bar other than its close, as of every price that is not stored, comes
 * from the source, and only the correction, its journal line and the
 * symbol's instrument are stored.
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
  const number = checkValue(input);
  const instrument = await instrumentToAdd(db, input);
  const read = { provider: input.provider, now: input.now };
  const wants = [{ symbol, from: date, before: addDays(date, 1) }];
  const { unstored } =
    kind === "bar" && field !== "close"
      ? await pricesFromSource(db, { ...read, wants })
      : await pricesForRead(db, { ...read, wants });
  const rawValue = await rawValueOf(db, input, number, unstored);
  const text = journalText(language);
  return runTransaction(db, async (tx) => {
    if (instrument !== null) {
      await tx.insert(instruments).values(instrument).onConflictDoNothing();
    }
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
