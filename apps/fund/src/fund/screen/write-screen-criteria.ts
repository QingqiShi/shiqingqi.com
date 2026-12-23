import { isDeepStrictEqual } from "node:util";
import { desc, eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { requirePm } from "../agents/require-pm.ts";
import { canReword, type Written } from "../decisions/can-reword.ts";
import {
  screenCriteria,
  type ScreenCriteriaVersion,
} from "../decisions/decisions-schema.ts";
import type { ScreenMeasure } from "../runner/runner-tool-inputs.ts";
import { requireText } from "../server-error.ts";
import type { Agent } from "../types.ts";

/**
 * Stores a new version of the conditions of the fund's screen, which becomes
 * the current one. When the current one has the same conditions and can still
 * be reworded (`canReword`), it gets the new reason instead.
 */
export async function writeScreenCriteria(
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
    input: {
      conditions: { measure: ScreenMeasure; above?: number; below?: number }[];
      movers: { movePct: number; minMarketValueUsd: number };
      reason: string;
    };
    today: string;
    now: Date;
  },
): Promise<Written<ScreenCriteriaVersion>> {
  requirePm(writer, "set the conditions of the fund's screen");
  const criteria = {
    conditions: input.conditions.map(({ measure, above, below }) => ({
      measure,
      above: above ?? null,
      below: below ?? null,
    })),
    moverMovePct: input.movers.movePct,
    moverMinMarketValueUsd: input.movers.minMarketValueUsd,
  };
  const reason = requireText(input.reason, "reason");
  const last = (
    await db
      .select()
      .from(screenCriteria)
      .orderBy(desc(screenCriteria.writtenAt), desc(screenCriteria.id))
      .limit(1)
  ).at(0);
  if (
    last !== undefined &&
    isDeepStrictEqual(criteria, {
      conditions: last.conditions,
      moverMovePct: last.moverMovePct,
      moverMinMarketValueUsd: last.moverMinMarketValueUsd,
    }) &&
    (await canReword(db, last, { teamSessionId, today }))
  ) {
    const [row] = await db
      .update(screenCriteria)
      .set({ reason })
      .where(eq(screenCriteria.id, last.id))
      .returning();
    return { row, reworded: true };
  }
  const [row] = await db
    .insert(screenCriteria)
    .values({
      ...criteria,
      writtenAt: now,
      teamSessionId,
      writtenBy: writer.id,
      reason,
    })
    .returning();
  return { row, reworded: false };
}
