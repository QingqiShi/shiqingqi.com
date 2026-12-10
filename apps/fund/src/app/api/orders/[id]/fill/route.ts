import { z } from "zod";
import { json, signedInRoute } from "#src/auth/signed-in-route.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { deskDenied } from "#src/fund/desk/desk-denied.ts";
import { DeskError } from "#src/fund/desk/desk-error.ts";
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
  /** The ids of the order's fills that the form showed when it opened; a caller with no form, such as a dev script, sends none. */
  seen: z.array(z.uuid()).optional(),
});

/**
 * The user records that an order traded. The fund now holds the stock, so
 * the prices that the book reads for it are fetched and stored before the
 * response: the page that reloads then values the stock at its close. The
 * fill is recorded first. When the fetch fails, the next refresh stores the
 * prices, so a failure of the data source never blocks a fill.
 */
export async function POST(
  request: Request,
  ctx: RouteContext<"/api/orders/[id]/fill">,
) {
  const id = z.uuid().safeParse((await ctx.params).id);
  return signedInRoute(bodySchema, async (body) => {
    if (!id.success) return deskDenied(new DeskError(404, NO_SUCH_ORDER));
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
      if (error instanceof DeskError) return deskDenied(error);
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
