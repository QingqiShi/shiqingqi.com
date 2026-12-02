import { z } from "zod";
import { json, signedInRoute } from "#src/auth/signed-in-route.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { addOrderNote } from "#src/fund/desk/add-order-note.ts";
import { DeskError } from "#src/fund/desk/desk-error.ts";
import { deskRefusal } from "#src/fund/desk/desk-refusal.ts";
import { NO_SUCH_ORDER } from "#src/fund/desk/desk-text.ts";

const bodySchema = z.object({ body: z.string() });

/** The owner leaves a note on an order for the team. */
export async function POST(
  request: Request,
  ctx: RouteContext<"/api/orders/[id]/notes">,
) {
  const id = z.uuid().safeParse((await ctx.params).id);
  return signedInRoute(bodySchema, async ({ body }) => {
    try {
      if (!id.success) throw new DeskError(404, NO_SUCH_ORDER);
      await addOrderNote(getFundDb(), { orderId: id.data, body });
    } catch (error) {
      if (error instanceof DeskError) return deskRefusal(error);
      throw error;
    }
    return json({ ok: true });
  })(request);
}
