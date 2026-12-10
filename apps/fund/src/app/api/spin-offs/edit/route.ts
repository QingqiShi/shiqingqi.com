import { z } from "zod";
import { json, signedInRoute } from "#src/auth/signed-in-route.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { DeskError } from "#src/fund/desk/desk-error.ts";
import { deskRefusal } from "#src/fund/desk/desk-refusal.ts";
import { editSpinOff } from "#src/fund/desk/edit-spin-off.ts";
import { yahooMarketProvider } from "#src/fund/market/yahoo-market-provider.ts";
import { reportLanguageFromEnv } from "#src/fund/trade-log/say-in.ts";

const ticker = z
  .string()
  .trim()
  .min(1)
  .transform((value) => value.toUpperCase());

const bodySchema = z.object({
  parentSymbol: ticker,
  /** The recorded spin-off that the new values replace. */
  was: z.object({
    parentSymbol: ticker,
    date: z.iso.date(),
    newSymbol: ticker,
  }),
  date: z.iso.date(),
  newSymbol: ticker,
  /** Whole shares of the new company. */
  shares: z.number().int().nonnegative(),
  /** USD the broker paid for the part of a share. */
  cashUsd: z.number().nonnegative(),
});

/** The user changes a recorded spin-off. */
export async function POST(request: Request) {
  return signedInRoute(bodySchema, async (body) => {
    try {
      const recorded = await editSpinOff(getFundDb(), {
        ...body,
        provider: yahooMarketProvider(),
        language: reportLanguageFromEnv(process.env.FUND_REPORT_LANGUAGE),
      });
      return json({ ok: true, ...recorded });
    } catch (error) {
      if (error instanceof DeskError) return deskRefusal(error);
      throw error;
    }
  })(request);
}
