import { z } from "zod";
import { json, signedInRoute } from "#src/auth/signed-in-route.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { DeskError } from "#src/fund/desk/desk-error.ts";
import { deskRefusal } from "#src/fund/desk/desk-refusal.ts";
import { NO_SUCH_FILL } from "#src/fund/desk/edit-fill.ts";
import { removeFill } from "#src/fund/desk/remove-fill.ts";
import { reportLanguageFromEnv } from "#src/fund/trade-log/say-in.ts";

/** The user takes a recorded fill out of the book. */
export async function POST(
  request: Request,
  ctx: RouteContext<"/api/fills/[id]/remove">,
) {
  const id = z.uuid().safeParse((await ctx.params).id);
  return signedInRoute(z.object({}), async () => {
    try {
      if (!id.success) throw new DeskError(404, NO_SUCH_FILL);
      await removeFill(getFundDb(), {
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
