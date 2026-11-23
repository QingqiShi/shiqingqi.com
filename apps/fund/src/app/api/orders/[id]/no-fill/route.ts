import { z } from "zod";
import { json, signedInRoute } from "#src/auth/signed-in-route.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { DeskError } from "#src/fund/desk/desk-error.ts";
import { deskRefusal } from "#src/fund/desk/desk-refusal.ts";
import { NO_SUCH_ORDER } from "#src/fund/desk/desk-text.ts";
import { recordNoFill } from "#src/fund/desk/record-no-fill.ts";
import { reportLanguageFromEnv } from "#src/fund/journal/say-in.ts";

const bodySchema = z.object({ through: z.iso.date() });

/** The owner says an order did not trade in any session up to `through`. */
export async function POST(
  request: Request,
  ctx: RouteContext<"/api/orders/[id]/no-fill">,
) {
  const id = z.uuid().safeParse((await ctx.params).id);
  return signedInRoute(bodySchema, async ({ through }) => {
    if (!id.success) return deskRefusal(new DeskError(404, NO_SUCH_ORDER));
    try {
      await recordNoFill(getFundDb(), {
        orderId: id.data,
        through,
        language: reportLanguageFromEnv(process.env.FUND_REPORT_LANGUAGE),
      });
    } catch (error) {
      if (error instanceof DeskError) return deskRefusal(error);
      throw error;
    }
    return json({ ok: true });
  })(request);
}
