import type { FundDb } from "#src/db/types.ts";
import { requirePm } from "../agents/require-pm.ts";
import {
  screenCriteria,
  type ScreenCriteriaVersion,
} from "../decisions/decisions-schema.ts";
import type { ScreenMeasure } from "../runner/runner-tool-inputs.ts";
import { requireText } from "../server-error.ts";
import type { Agent } from "../types.ts";

/** Stores a new version of the conditions of the fund's screen, which becomes the current one. */
export async function writeScreenCriteria(
  db: FundDb,
  {
    writer,
    teamSessionId,
    input,
    now,
  }: {
    writer: Pick<Agent, "id" | "role">;
    teamSessionId: string | null;
    input: {
      conditions: { measure: ScreenMeasure; above?: number; below?: number }[];
      movers: { movePct: number; minMarketValueUsd: number };
      reason: string;
    };
    now: Date;
  },
): Promise<ScreenCriteriaVersion> {
  requirePm(writer, "set the conditions of the fund's screen");
  const [row] = await db
    .insert(screenCriteria)
    .values({
      conditions: input.conditions.map(({ measure, above, below }) => ({
        measure,
        above: above ?? null,
        below: below ?? null,
      })),
      moverMovePct: input.movers.movePct,
      moverMinMarketValueUsd: input.movers.minMarketValueUsd,
      writtenAt: now,
      teamSessionId,
      writtenBy: writer.id,
      reason: requireText(input.reason, "reason"),
    })
    .returning();
  return row;
}
