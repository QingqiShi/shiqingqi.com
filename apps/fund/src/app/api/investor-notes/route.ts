import { z } from "zod";
import { json, signedInRoute } from "#src/auth/signed-in-route.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { addInvestorNote } from "#src/fund/desk/add-investor-note.ts";
import { DeskError } from "#src/fund/desk/desk-error.ts";
import { deskRefusal } from "#src/fund/desk/desk-refusal.ts";

const bodySchema = z.object({ body: z.string() });

/** The user, as the investor, writes a note to the portfolio manager. */
export async function POST(request: Request) {
  return signedInRoute(bodySchema, async ({ body }) => {
    try {
      await addInvestorNote(getFundDb(), { body });
    } catch (error) {
      if (error instanceof DeskError) return deskRefusal(error);
      throw error;
    }
    return json({ ok: true });
  })(request);
}
