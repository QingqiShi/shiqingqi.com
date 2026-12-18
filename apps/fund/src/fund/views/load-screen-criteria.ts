import { desc } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import {
  screenCriteria,
  type ScreenCriteriaVersion,
} from "../decisions/decisions-schema.ts";
import type { ScreenCondition } from "../market/types.ts";

/** One version of the screen's conditions, as the investor reads it. */
export interface ScreenCriteriaRecord {
  id: string;
  writtenAt: Date;
  teamSessionId: string | null;
  conditions: ScreenCondition[];
  moverMovePct: number;
  moverMinMarketValueUsd: number;
  reason: string;
}

export function screenCriteriaRecord(
  row: ScreenCriteriaVersion,
): ScreenCriteriaRecord {
  return {
    id: row.id,
    writtenAt: row.writtenAt,
    teamSessionId: row.teamSessionId,
    conditions: row.conditions,
    moverMovePct: row.moverMovePct,
    moverMinMarketValueUsd: row.moverMinMarketValueUsd,
    reason: row.reason,
  };
}

/** Every version of the conditions that the portfolio manager set for the fund's screen, newest first. The first is the current one. */
export async function loadScreenCriteria(
  db: FundDb,
): Promise<ScreenCriteriaRecord[]> {
  const rows = await db
    .select()
    .from(screenCriteria)
    .orderBy(desc(screenCriteria.writtenAt), desc(screenCriteria.id));
  return rows.map(screenCriteriaRecord);
}
