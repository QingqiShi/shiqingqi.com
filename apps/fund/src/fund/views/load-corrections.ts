import "server-only";
import type { FundDb } from "#src/db/types.ts";
import { jsonValueSchema } from "../corrections/correction-fields.ts";
import { listCorrections } from "../corrections/list-corrections.ts";
import { MARKET_TIME_ZONE } from "../guardrails.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import type { CorrectionItem } from "../ui/correction-list.tsx";

/** Every correction of market data, newest first, in force or not. */
export async function loadCorrections(db: FundDb): Promise<CorrectionItem[]> {
  const rows = await listCorrections(db);
  const seen = new Set<string>();
  return rows.map((row) => {
    const target = [row.kind, row.symbol, row.date, row.field].join("|");
    const replaced = row.revokedAt === null && seen.has(target);
    if (row.revokedAt === null) seen.add(target);
    return {
      id: row.id,
      kind: row.kind,
      symbol: row.symbol,
      date: row.date,
      field: row.field,
      raw: jsonValueSchema.parse(row.rawValue ?? null),
      corrected: jsonValueSchema.parse(row.correctedValue ?? null),
      basis: row.basis,
      author: row.author,
      revokedOn:
        row.revokedAt === null
          ? null
          : exchangeDate(row.revokedAt, MARKET_TIME_ZONE),
      revokeNote: row.revokeNote,
      replaced,
    };
  });
}
