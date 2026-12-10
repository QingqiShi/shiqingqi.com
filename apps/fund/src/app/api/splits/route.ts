import { z } from "zod";
import { json, signedInRoute } from "#src/auth/signed-in-route.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { deskDenied } from "#src/fund/desk/desk-denied.ts";
import { DeskError } from "#src/fund/desk/desk-error.ts";
import { recordSplit } from "#src/fund/desk/record-split.ts";
import { reportLanguageFromEnv } from "#src/fund/trade-log/say-in.ts";

const bodySchema = z.object({
  symbol: z.string().min(1),
  date: z.iso.date(),
  /** USD the broker paid for the fractional share. */
  cashUsd: z.number().nonnegative(),
  /** True when the broker shows no split. */
  notAtBroker: z.boolean().optional(),
  /** The user's ratio, new shares for old, for a split the user enters. */
  ratio: z
    .object({
      numerator: z.number().int().positive(),
      denominator: z.number().int().positive(),
    })
    .optional(),
});

/** The user records a split as the broker shows it, or records that the broker shows none. */
export async function POST(request: Request) {
  return signedInRoute(bodySchema, async (body) => {
    try {
      await recordSplit(getFundDb(), {
        ...body,
        language: reportLanguageFromEnv(process.env.FUND_REPORT_LANGUAGE),
      });
    } catch (error) {
      if (error instanceof DeskError) return deskDenied(error);
      throw error;
    }
    return json({ ok: true });
  })(request);
}
