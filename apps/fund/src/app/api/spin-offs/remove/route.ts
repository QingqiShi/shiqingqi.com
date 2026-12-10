import { z } from "zod";
import { json, signedInRoute } from "#src/auth/signed-in-route.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { DeskError } from "#src/fund/desk/desk-error.ts";
import { deskRefusal } from "#src/fund/desk/desk-refusal.ts";
import { removeSpinOff } from "#src/fund/desk/remove-spin-off.ts";
import { reportLanguageFromEnv } from "#src/fund/trade-log/say-in.ts";

const ticker = z
  .string()
  .trim()
  .min(1)
  .transform((value) => value.toUpperCase());

const bodySchema = z.object({
  parentSymbol: ticker,
  date: z.iso.date(),
  newSymbol: ticker,
});

/** The user deletes a recorded spin-off. */
export async function POST(request: Request) {
  return signedInRoute(bodySchema, async (body) => {
    try {
      await removeSpinOff(getFundDb(), {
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
