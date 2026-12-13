import { z } from "zod";
import { json, signedInRoute } from "#src/auth/signed-in-route.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { fundBlobStore } from "#src/fund/blobs/fund-blob-store.ts";
import { getTranslationModel } from "#src/translation/get-translation-model.ts";
import { MAX_TEXTS_PER_REQUEST } from "#src/translation/max-texts-per-request.ts";
import { translateTeamTexts } from "#src/translation/translate-team-texts.ts";

export const maxDuration = 300;

const bodySchema = z.object({
  texts: z.array(z.string().max(200_000)).max(MAX_TEXTS_PER_REQUEST),
});

/** The Chinese translation of each of the team's texts that a page shows, for the signed-in investor only. */
export async function POST(request: Request) {
  return signedInRoute(bodySchema, async ({ texts }) =>
    json({
      translations: await translateTeamTexts({
        db: getFundDb(),
        blobs: fundBlobStore(),
        model: getTranslationModel(),
        texts,
      }),
    }),
  )(request);
}
