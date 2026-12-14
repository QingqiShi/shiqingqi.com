import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { idealPortfolios, type IdealPortfolio } from "./decisions-schema.ts";

/** The ideal portfolio of a team session, or null when it has none. */
export async function loadIdealPortfolio(
  db: FundDb,
  teamSessionId: string,
): Promise<IdealPortfolio | null> {
  return (
    (
      await db
        .select()
        .from(idealPortfolios)
        .where(eq(idealPortfolios.teamSessionId, teamSessionId))
    ).at(0) ?? null
  );
}
