import { z } from "zod";
import { json, signedInRoute } from "#src/auth/signed-in-route.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { fundBlobStore } from "#src/fund/blobs/fund-blob-store.ts";
import { loadView } from "#src/fund/views/load-view.ts";
import { mapInWords } from "#src/fund/views/map-in-words.ts";
import { mapTexts } from "#src/fund/views/map-texts.ts";
import { getTranslationModel } from "#src/translation/get-translation-model.ts";
import { MAX_MAP_TEXTS_PER_REQUEST } from "#src/translation/max-texts-per-request.ts";
import { translateMapTexts } from "#src/translation/translate-map-texts.ts";
import { translateTeamTexts } from "#src/translation/translate-team-texts.ts";

export const maxDuration = 300;

const bodySchema = z.object({
  texts: z.array(z.string().max(200_000)).max(MAX_MAP_TEXTS_PER_REQUEST),
  /** The view of whose map the texts are part. */
  view: z.string().min(1).max(200).optional(),
});

/** The Chinese translation of each of the team's texts that a page shows, for the signed-in investor only. */
export async function POST(request: Request) {
  return signedInRoute(bodySchema, async ({ texts, view: name }) => {
    const db = getFundDb();
    const common = {
      db,
      blobs: fundBlobStore(),
      model: getTranslationModel(),
      texts,
    };
    const view = name === undefined ? null : await loadView(db, name);
    return json({
      translations:
        view === null
          ? await translateTeamTexts(common)
          : await translateMapTexts({
              ...common,
              map: {
                inWords: mapInWords(view.title ?? view.name, view.reasoning),
                texts: mapTexts(view.reasoning),
              },
            }),
    });
  })(request);
}
