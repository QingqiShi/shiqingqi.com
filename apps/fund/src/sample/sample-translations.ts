import type { FundDb } from "#src/db/types.ts";
import {
  mapTextKey,
  translationKey,
} from "#src/translation/translation-key.ts";
import { teamTextTranslations } from "#src/translation/translations-schema.ts";

/** Gives the English of a text back, and keeps the Chinese as its translation. */
export type Words = (en: string, zh: string) => string;

/** What the sample's texts are written with. */
export interface SampleWriting {
  words: Words;
  /** The date `days` calendar days after the sample's last session. */
  after: (days: number) => string;
}

/** The team writes in English, and a page in Chinese shows the stored translation. The sample stores its own, so that no page of it asks a model. */
export function sampleTranslations() {
  const chinese = new Map<string, string>();
  return {
    words: (en: string, zh: string) => {
      const kept = chinese.get(en);
      if (kept !== undefined && kept !== zh) {
        throw new Error(`Two translations of one sample text: ${en}`);
      }
      chinese.set(en, zh);
      return en;
    },
    chineseOf: (en: string) => {
      const zh = chinese.get(en);
      if (zh === undefined) {
        throw new Error(`A sample text has no translation: ${en}`);
      }
      return zh;
    },
    store: async (db: FundDb) => {
      await db.insert(teamTextTranslations).values(
        [...chinese].flatMap(([en, text]) => [
          { key: translationKey(en), text },
          { key: mapTextKey(en), text },
        ]),
      );
    },
  };
}

export type SampleTranslations = ReturnType<typeof sampleTranslations>;
