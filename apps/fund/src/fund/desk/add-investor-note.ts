import type { FundDb } from "#src/db/types.ts";
import { DeskError } from "./desk-error.ts";
import { deskText } from "./desk-text.ts";
import { investorNotes } from "./investor-notes-schema.ts";

/** Stores a note that the user, as the investor, writes to the portfolio manager. */
export async function addInvestorNote(
  db: FundDb,
  { body, now = new Date() }: { body: string; now?: Date },
): Promise<{ id: string }> {
  const text = body.trim();
  if (text === "") {
    throw new DeskError(
      400,
      deskText(({ say }) => say("Write the note first.", "请先写下留言。")),
    );
  }
  const [row] = await db
    .insert(investorNotes)
    .values({ body: text, createdAt: now })
    .returning({ id: investorNotes.id });
  return row;
}
