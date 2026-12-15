import { z } from "zod";
import { json, signedInRoute } from "#src/auth/signed-in-route.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { deskDenied } from "#src/fund/desk/desk-denied.ts";
import { DeskError } from "#src/fund/desk/desk-error.ts";
import { NO_SUCH_ORDER } from "#src/fund/desk/desk-text.ts";
import { markCancelHandled } from "#src/fund/desk/mark-cancel-handled.ts";

/** The user says that a cancelled order needs nothing more at the broker. */
export async function POST(
  request: Request,
  ctx: RouteContext<"/api/orders/[id]/cancel-handled">,
) {
  const id = z.uuid().safeParse((await ctx.params).id);
  return signedInRoute(z.object({}), async () => {
    try {
      if (!id.success) throw new DeskError(404, NO_SUCH_ORDER);
      await markCancelHandled(getFundDb(), { orderId: id.data });
    } catch (error) {
      if (error instanceof DeskError) return deskDenied(error);
      throw error;
    }
    return json({ ok: true });
  })(request);
}
