import { z } from "zod";
import { json, signedInRoute } from "#src/auth/signed-in-route.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { deleteCloseCorrection } from "#src/fund/corrections/delete-close-correction.ts";
import { DeskError } from "#src/fund/desk/desk-error.ts";
import { deskRefusal } from "#src/fund/desk/desk-refusal.ts";

const bodySchema = z.object({ id: z.uuid() });

/** The owner deletes a correction of a close. */
export async function POST(request: Request) {
  return signedInRoute(bodySchema, async ({ id }) => {
    try {
      await deleteCloseCorrection(getFundDb(), id);
    } catch (error) {
      if (error instanceof DeskError) return deskRefusal(error);
      throw error;
    }
    return json({ ok: true });
  })(request);
}
