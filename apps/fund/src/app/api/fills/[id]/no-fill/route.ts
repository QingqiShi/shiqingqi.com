import { z } from "zod";
import { json, signedInRoute } from "#src/auth/signed-in-route.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { changeFillToNoFill } from "#src/fund/desk/change-fill-to-no-fill.ts";
import { DeskError } from "#src/fund/desk/desk-error.ts";
import { deskRefusal } from "#src/fund/desk/desk-refusal.ts";
import { NO_SUCH_FILL } from "#src/fund/desk/edit-fill.ts";
import { reportLanguageFromEnv } from "#src/fund/journal/say-in.ts";

/** The owner changes the answer about an order from a fill to "not filled". */
export async function POST(
  request: Request,
  ctx: RouteContext<"/api/fills/[id]/no-fill">,
) {
  const id = z.uuid().safeParse((await ctx.params).id);
  return signedInRoute(z.object({}), async () => {
    try {
      if (!id.success) throw new DeskError(404, NO_SUCH_FILL);
      await changeFillToNoFill(getFundDb(), {
        fillId: id.data,
        language: reportLanguageFromEnv(process.env.FUND_REPORT_LANGUAGE),
      });
    } catch (error) {
      if (error instanceof DeskError) return deskRefusal(error);
      throw error;
    }
    return json({ ok: true });
  })(request);
}
