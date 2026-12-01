import { runTransaction } from "@tuja/server-db/run-transaction";
import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { dataCorrections, journalEntries } from "../fund-schema.ts";
import { journalText } from "../journal/journal-text.ts";
import type { ReportLanguage } from "../journal/say-in.ts";
import type { DataCorrection } from "../types.ts";
import { CorrectionError } from "./correction-error.ts";

/**
 * The owner withdraws a correction: readers use the raw value again, or an
 * older correction of the same field that is still in force.
 */
export async function revokeCorrection(
  db: FundDb,
  id: string,
  note: string,
  {
    language = "zh",
    now = new Date(),
  }: { language?: ReportLanguage; now?: Date } = {},
): Promise<DataCorrection> {
  const text = journalText(language);
  return runTransaction(db, async (tx) => {
    const row = (
      await tx
        .select()
        .from(dataCorrections)
        .where(eq(dataCorrections.id, id))
        .for("update")
    ).at(0);
    if (!row)
      throw new CorrectionError("not_found", "There is no such correction.");
    if (row.revokedAt !== null) {
      throw new CorrectionError(
        "already_revoked",
        "The correction is already revoked.",
      );
    }
    const revokeNote = note.trim() === "" ? null : note.trim();
    const [revoked] = await tx
      .update(dataCorrections)
      .set({ revokedAt: now, revokeNote })
      .where(eq(dataCorrections.id, id))
      .returning();
    await tx.insert(journalEntries).values({
      date: row.date,
      symbol: row.symbol,
      kind: "correction",
      summary: text.correctionRevoked(
        `${row.symbol} ${row.kind} ${row.date} ${row.field}`,
      ),
      rationale: revokeNote ?? "",
    });
    return revoked;
  });
}
