import {
  and,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  type SQL,
} from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { dataCorrections } from "../fund-schema.ts";
import type { DataCorrection } from "../types.ts";
import type { CorrectionKind } from "./correction-fields.ts";

export interface CorrectionFilter {
  kind?: CorrectionKind;
  symbols?: readonly string[];
  /** `active`: not revoked; `revoked`: revoked; `all` when left out. */
  status?: "active" | "revoked" | "all";
}

/** The corrections that match `filter`, newest first. */
export async function listCorrections(
  db: FundDb,
  { kind, symbols, status = "all" }: CorrectionFilter = {},
): Promise<DataCorrection[]> {
  const conditions: SQL[] = [];
  if (kind !== undefined) conditions.push(eq(dataCorrections.kind, kind));
  if (symbols !== undefined) {
    if (symbols.length === 0) return [];
    conditions.push(inArray(dataCorrections.symbol, symbols));
  }
  if (status === "active") conditions.push(isNull(dataCorrections.revokedAt));
  if (status === "revoked")
    conditions.push(isNotNull(dataCorrections.revokedAt));
  return db
    .select()
    .from(dataCorrections)
    .where(and(...conditions))
    .orderBy(desc(dataCorrections.createdAt), desc(dataCorrections.id));
}
