import { z } from "zod";
import { json, signedInRoute } from "#src/auth/signed-in-route.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { CorrectionError } from "#src/fund/corrections/correction-error.ts";
import { revokeCorrection } from "#src/fund/corrections/revoke-correction.ts";
import type { DeskText } from "#src/fund/desk/desk-error.ts";
import { deskText } from "#src/fund/desk/desk-text.ts";
import { reportLanguageFromEnv } from "#src/fund/journal/say-in.ts";

const NO_SUCH_CORRECTION = deskText(({ say }) =>
  say("There is no such correction.", "没有这条更正。"),
);

function refusal(text: DeskText, status: number): Response {
  return json({ error: text.en, text }, status);
}

const bodySchema = z.object({ note: z.string().max(2000).default("") });

/** The owner withdraws a seat's correction of market data. */
export async function POST(
  request: Request,
  ctx: RouteContext<"/api/corrections/[id]/revoke">,
) {
  const id = z.uuid().safeParse((await ctx.params).id);
  return signedInRoute(bodySchema, async ({ note }) => {
    if (!id.success) return refusal(NO_SUCH_CORRECTION, 404);
    try {
      await revokeCorrection(getFundDb(), id.data, note, {
        language: reportLanguageFromEnv(process.env.FUND_REPORT_LANGUAGE),
      });
    } catch (error) {
      if (error instanceof CorrectionError) {
        return error.code === "not_found"
          ? refusal(NO_SUCH_CORRECTION, 404)
          : refusal(
              deskText(({ say }) =>
                say(
                  "The correction is already revoked.",
                  "这条更正已经撤销了。",
                ),
              ),
              409,
            );
      }
      throw error;
    }
    return json({ ok: true });
  })(request);
}
