import { z } from "zod";
import { json, signedInRoute } from "#src/auth/signed-in-route.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { DeskError } from "#src/fund/desk/desk-error.ts";
import { deskRefusal } from "#src/fund/desk/desk-refusal.ts";
import { NO_SUCH_ORDER } from "#src/fund/desk/desk-text.ts";
import { recordFill } from "#src/fund/desk/record-fill.ts";
import {
  devLocalDbDir,
  marketProviderFor,
} from "#src/fund/market/market-provider-for.ts";
import { refreshMarketData } from "#src/fund/market/refresh-market-data.ts";
import { reportLanguageFromEnv } from "#src/fund/trade-log/say-in.ts";

const bodySchema = z.object({
  quantity: z.number().int().positive(),
  /** USD per share. */
  price: z.number().positive(),
  /** The broker's commission, in USD. */
  fee: z.number().nonnegative(),
  filledOn: z.iso.date(),
  /** A note for the team, left with the fill. */
  note: z.string().optional(),
  /** The ids of the order's fills that the form showed when it opened; a caller that shows none, such as a dev script, sends none. */
  seen: z.array(z.uuid()).optional(),
});

/**
 * The user says an order traded. The fund now holds the stock, so the
 * prices that the book reads of it are fetched and stored before the
 * answer: the page that reloads on it values the stock at its close. The
 * fill is recorded first, and a failed fetch leaves the prices to the next
 * refresh, so the source never stops a fill.
 */
export async function POST(
  request: Request,
  ctx: RouteContext<"/api/orders/[id]/fill">,
) {
  const id = z.uuid().safeParse((await ctx.params).id);
  return signedInRoute(bodySchema, async (body) => {
    if (!id.success) return deskRefusal(new DeskError(404, NO_SUCH_ORDER));
    const db = getFundDb();
    let recorded: { fillId: string; symbol: string };
    try {
      recorded = await recordFill(db, {
        orderId: id.data,
        quantity: body.quantity,
        price: body.price,
        fee: body.fee,
        filledOn: body.filledOn,
        note: body.note,
        seen: body.seen,
        language: reportLanguageFromEnv(process.env.FUND_REPORT_LANGUAGE),
      });
    } catch (error) {
      if (error instanceof DeskError) return deskRefusal(error);
      throw error;
    }
    await refreshMarketData(db, {
      now: new Date(),
      provider: marketProviderFor(devLocalDbDir()),
      symbols: [recorded.symbol],
    }).catch(() => undefined);
    return json({ ok: true, fillId: recorded.fillId });
  })(request);
}
