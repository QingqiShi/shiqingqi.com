import { z } from "zod";
import { json, signedInRoute } from "#src/auth/signed-in-route.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { correctClose } from "#src/fund/corrections/correct-close.ts";
import { DeskError } from "#src/fund/desk/desk-error.ts";
import { deskRefusal } from "#src/fund/desk/desk-refusal.ts";
import { reportLanguageFromEnv } from "#src/fund/trade-log/say-in.ts";

const bodySchema = z.object({
  symbol: z.string().min(1),
  date: z.iso.date(),
  close: z.number().positive(),
  note: z.string().max(2000),
});

/** The user corrects a stored close. */
export async function POST(request: Request) {
  return signedInRoute(bodySchema, async (body) => {
    try {
      await correctClose(getFundDb(), {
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
