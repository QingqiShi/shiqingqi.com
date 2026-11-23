import { and, asc, eq, gte, inArray, isNull, lt, type SQL } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { dataCorrections } from "../fund-schema.ts";
import type { DataCorrection } from "../types.ts";
import {
  jsonValueSchema,
  type CorrectionKind,
  type FieldCorrection,
} from "./correction-fields.ts";

export interface ActiveCorrection extends FieldCorrection {
  symbol: string;
  date: string;
}

/** The corrections in force of a row, by field. */
export type RowCorrections = ReadonlyMap<string, ActiveCorrection>;

/** In force of each row, keyed by `rowKey(symbol, date)`. */
export type ActiveCorrections = ReadonlyMap<string, RowCorrections>;

export function rowKey(symbol: string, date: string): string {
  return `${symbol}|${date}`;
}

export function toFieldCorrection(
  row: Pick<
    DataCorrection,
    | "id"
    | "field"
    | "rawValue"
    | "correctedValue"
    | "basis"
    | "author"
    | "createdAt"
  >,
): FieldCorrection {
  return {
    correctionId: row.id,
    field: row.field,
    raw: jsonValueSchema.parse(row.rawValue ?? null),
    corrected: jsonValueSchema.parse(row.correctedValue ?? null),
    basis: row.basis,
    author: row.author,
    createdAt: row.createdAt,
  };
}

/**
 * The corrections in force of one kind for `symbols`: for each (symbol,
 * date, field), the newest one that is not revoked.
 */
export async function loadActiveCorrections(
  db: FundDb,
  kind: CorrectionKind,
  symbols: readonly string[],
  { from, before }: { from?: string; before?: string } = {},
): Promise<ActiveCorrections> {
  const byRow = new Map<string, Map<string, ActiveCorrection>>();
  if (symbols.length === 0) return byRow;
  const conditions: SQL[] = [
    eq(dataCorrections.kind, kind),
    inArray(dataCorrections.symbol, symbols),
    isNull(dataCorrections.revokedAt),
  ];
  if (from !== undefined) conditions.push(gte(dataCorrections.date, from));
  if (before !== undefined) conditions.push(lt(dataCorrections.date, before));
  const rows = await db
    .select()
    .from(dataCorrections)
    .where(and(...conditions))
    .orderBy(asc(dataCorrections.createdAt), asc(dataCorrections.id));
  for (const row of rows) {
    const key = rowKey(row.symbol, row.date);
    let fields = byRow.get(key);
    if (!fields) {
      fields = new Map();
      byRow.set(key, fields);
    }
    fields.set(row.field, {
      ...toFieldCorrection(row),
      symbol: row.symbol,
      date: row.date,
    });
  }
  return byRow;
}

/** The corrected number of `field`, or `raw` when no correction is in force. */
export function correctedNumber(
  corrections: RowCorrections | undefined,
  field: string,
  raw: number,
): number {
  const corrected = corrections?.get(field)?.corrected;
  return typeof corrected === "number" ? corrected : raw;
}
