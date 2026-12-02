import { z } from "zod";
import { json, signedInRoute } from "#src/auth/signed-in-route.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { DeskError } from "#src/fund/desk/desk-error.ts";
import { deskRefusal } from "#src/fund/desk/desk-refusal.ts";
import { NO_SUCH_ORDER } from "#src/fund/desk/desk-text.ts";
import { recordFill } from "#src/fund/desk/record-fill.ts";
import { reportLanguageFromEnv } from "#src/fund/journal/say-in.ts";

const bodySchema = z.object({
  quantity: z.number().int().positive(),
  /** USD per share. */
  price: z.number().positive(),
  /** The broker's commission, in USD. */
  fee: z.number().nonnegative(),
  filledOn: z.iso.date(),
  /** A note for the team, left with the fill. */
  note: z.string().optional(),
});

/** The owner says an order traded. */
export async function POST(
  request: Request,
  ctx: RouteContext<"/api/orders/[id]/fill">,
) {
  const id = z.uuid().safeParse((await ctx.params).id);
  return signedInRoute(bodySchema, async (body) => {
    if (!id.success) return deskRefusal(new DeskError(404, NO_SUCH_ORDER));
    try {
      await recordFill(getFundDb(), {
        orderId: id.data,
        quantity: body.quantity,
        price: body.price,
        fee: body.fee,
        filledOn: body.filledOn,
        note: body.note,
        language: reportLanguageFromEnv(process.env.FUND_REPORT_LANGUAGE),
      });
    } catch (error) {
      if (error instanceof DeskError) return deskRefusal(error);
      throw error;
    }
    return json({ ok: true });
  })(request);
}
