import { z } from "zod";
import { json, signedInRoute } from "#src/auth/signed-in-route.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { DeskError } from "#src/fund/desk/desk-error.ts";
import { deskRefusal } from "#src/fund/desk/desk-refusal.ts";
import { resolveTicker } from "#src/fund/desk/resolve-ticker.ts";
import { yahooMarketProvider } from "#src/fund/market/yahoo-market-provider.ts";

const bodySchema = z.object({
  symbol: z
    .string()
    .trim()
    .min(1)
    .transform((value) => value.toUpperCase()),
});

/** The company a ticker names, so that the owner can check it before recording a spin-off. */
export async function POST(request: Request) {
  return signedInRoute(bodySchema, async (body) => {
    try {
      return json(
        await resolveTicker(getFundDb(), yahooMarketProvider(), body.symbol),
      );
    } catch (error) {
      if (error instanceof DeskError) return deskRefusal(error);
      throw error;
    }
  })(request);
}
