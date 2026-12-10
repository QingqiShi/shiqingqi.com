import { z } from "zod";
import { json, signedInRoute } from "#src/auth/signed-in-route.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { DeskError } from "#src/fund/desk/desk-error.ts";
import { deskRefusal } from "#src/fund/desk/desk-refusal.ts";
import { editFill, NO_SUCH_FILL } from "#src/fund/desk/edit-fill.ts";
import { reportLanguageFromEnv } from "#src/fund/trade-log/say-in.ts";

const bodySchema = z.object({
  quantity: z.number().int().positive(),
  /** USD per share. */
  price: z.number().positive(),
  /** The broker's commission, in USD. */
  fee: z.number().nonnegative(),
  filledOn: z.iso.date(),
  /** A note for the team, from a record of a fill that became this edit. */
  note: z.string().optional(),
});

/** The user changes a recorded fill. */
export async function POST(
  request: Request,
  ctx: RouteContext<"/api/fills/[id]">,
) {
  const id = z.uuid().safeParse((await ctx.params).id);
  return signedInRoute(bodySchema, async (body) => {
    try {
      if (!id.success) throw new DeskError(404, NO_SUCH_FILL);
      await editFill(getFundDb(), {
        fillId: id.data,
        ...body,
        language: reportLanguageFromEnv(process.env.FUND_REPORT_LANGUAGE),
      });
    } catch (error) {
      if (error instanceof DeskError) return deskRefusal(error);
      throw error;
    }
    return json({ ok: true });
  })(request);
}
