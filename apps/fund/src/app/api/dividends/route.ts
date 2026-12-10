import { z } from "zod";
import { json, signedInRoute } from "#src/auth/signed-in-route.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { DeskError } from "#src/fund/desk/desk-error.ts";
import { deskRefusal } from "#src/fund/desk/desk-refusal.ts";
import { recordDividend } from "#src/fund/desk/record-dividend.ts";
import { reportLanguageFromEnv } from "#src/fund/trade-log/say-in.ts";

const bodySchema = z.object({
  symbol: z.string().min(1),
  exDate: z.iso.date(),
  /** USD before the withholding tax. */
  gross: z.number().positive(),
  /** USD of tax withheld. */
  tax: z.number().nonnegative(),
  receivedOn: z.iso.date(),
});

/** The user records a dividend the fund received. */
export async function POST(request: Request) {
  return signedInRoute(bodySchema, async (body) => {
    try {
      await recordDividend(getFundDb(), {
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
