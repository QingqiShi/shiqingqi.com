import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { orderNotes, orders } from "../fund-schema.ts";
import { DeskError } from "./desk-error.ts";
import { deskText, NO_SUCH_ORDER } from "./desk-text.ts";

/** Stores the owner's note on an order of any status, for the team. */
export async function addOrderNote(
  db: FundDb,
  {
    orderId,
    body,
    now = new Date(),
  }: { orderId: string; body: string; now?: Date },
): Promise<{ id: string }> {
  const text = body.trim();
  if (text === "") {
    throw new DeskError(
      400,
      deskText(({ say }) => say("Write the note first.", "请先写下留言。")),
    );
  }
  const order = (
    await db
      .select({ id: orders.id })
      .from(orders)
      .where(eq(orders.id, orderId))
  ).at(0);
  if (!order) throw new DeskError(404, NO_SUCH_ORDER);
  const [row] = await db
    .insert(orderNotes)
    .values({ orderId, body: text, createdAt: now })
    .returning({ id: orderNotes.id });
  return row;
}
