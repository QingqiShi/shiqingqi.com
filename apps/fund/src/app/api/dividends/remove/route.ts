import { z } from "zod";
import { json, signedInRoute } from "#src/auth/signed-in-route.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { deskDenied } from "#src/fund/desk/desk-denied.ts";
import { DeskError } from "#src/fund/desk/desk-error.ts";
import { removeDividend } from "#src/fund/desk/remove-dividend.ts";

const bodySchema = z.object({
  symbol: z.string().min(1),
  exDate: z.iso.date(),
});

/** The user changes the answer about a recorded dividend to "not received". */
export async function POST(request: Request) {
  return signedInRoute(bodySchema, async (body) => {
    try {
      await removeDividend(getFundDb(), body);
    } catch (error) {
      if (error instanceof DeskError) return deskDenied(error);
      throw error;
    }
    return json({ ok: true });
  })(request);
}
