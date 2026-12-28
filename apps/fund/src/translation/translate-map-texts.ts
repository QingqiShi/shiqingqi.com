import { harnessKeys } from "@tuja/agent-harness/harness-keys";
import { readHarnessValues } from "@tuja/agent-harness/read-harness-values";
import type { PromptSection } from "@tuja/agent-harness/types";
import { promptOf } from "@tuja/agent-harness/value-of";
import { generateText, Output, type LanguageModel } from "ai";
import "server-only";
import { z } from "zod";
import type { FundDb } from "#src/db/types.ts";
import type { BlobStore } from "#src/fund/blobs/types.ts";
import { HARNESS_IDS } from "#src/fund/runner/harness-ids.ts";
import { mapTextKey, readStored, store } from "./translate-team-texts.ts";

export const mapTranslationPrompt: readonly PromptSection[] = [
  {
    key: harnessKeys.prompt("map"),
    title: { en: "Prompt for a map", zh: "翻译因果图的提示词" },
    condition: {
      en: "In place of the other prompt, when the text is part of the map of a view.",
      zh: "翻译大判断的因果图时，用它代替另一段提示词。",
    },
  },
];

const answerSchema = z.object({
  translations: z.array(z.object({ number: z.number(), text: z.string() })),
});

/** A translation this short is a name that the other parts of the map use. */
const LONGEST_NAME = 40;

/** Whether a part of a map has anything to translate: also a figure such as `$1tn` has. */
export function hasWords(text: string): boolean {
  return /[A-Za-z]/.test(text);
}

/** The translation of each of `parts` that the model gave one for. */
async function askForParts(
  model: LanguageModel,
  {
    map,
    parts,
    known,
  }: {
    map: string;
    parts: readonly string[];
    known: ReadonlyMap<string, string>;
  },
): Promise<Map<string, string>> {
  const values = await readHarnessValues(HARNESS_IDS.translator);
  const names = [...known]
    .filter(([text]) => text.length <= LONGEST_NAME)
    .map(([text, translated]) => `${text} = ${translated}`);
  const { output } = await generateText({
    model,
    output: Output.object({ schema: answerSchema }),
    instructions: promptOf(mapTranslationPrompt, values),
    messages: [
      {
        role: "user",
        content: [
          `<map>\n${map}\n</map>`,
          ...(names.length === 0
            ? []
            : [`<translated>\n${names.join("\n")}\n</translated>`]),
          `<parts>\n${parts.map((part, index) => `<part number="${String(index + 1)}">${part}</part>`).join("\n")}\n</parts>`,
          `Translate the ${String(parts.length)} parts into Simplified Chinese.`,
        ].join("\n\n"),
      },
    ],
    maxOutputTokens: 16_000,
    abortSignal: AbortSignal.timeout(120_000),
  });
  return new Map(
    output.translations.flatMap(({ number, text }) => {
      const part = number < 1 ? undefined : parts.at(number - 1);
      return part === undefined || text.trim() === ""
        ? []
        : [[part, text.trim()]];
    }),
  );
}

/**
 * The Chinese translation of parts of a map, in order, made in one call with
 * the whole map in sight. As with `translateTeamTexts`, a part is translated
 * once and kept, and the answer is null for a part whose translation failed.
 */
export async function translateMapTexts({
  db,
  blobs,
  model,
  texts,
  map,
}: {
  db: FundDb;
  blobs: BlobStore | null;
  model: LanguageModel | null;
  texts: readonly string[];
  /** The map in words, and each text in it. */
  map: { inWords: string; texts: readonly string[] };
}): Promise<(string | null)[]> {
  const all = [...new Set([...texts, ...map.texts])].filter(hasWords);
  const textOf = new Map(all.map((text) => [mapTextKey(text), text]));
  const known = new Map<string, string>();
  for (const [key, translated] of await readStored(db, blobs, [
    ...textOf.keys(),
  ])) {
    const text = textOf.get(key);
    if (text !== undefined) known.set(text, translated);
  }
  // The second time is for the parts that the model skipped.
  for (let time = 0; time < 2 && model !== null; time += 1) {
    const parts = [...new Set(texts)].filter(
      (text) => hasWords(text) && !known.has(text),
    );
    if (parts.length === 0) break;
    try {
      const translated = await askForParts(model, {
        map: map.inWords,
        parts,
        known,
      });
      for (const [part, text] of translated) {
        await store(db, blobs, mapTextKey(part), text);
        known.set(part, text);
      }
    } catch (error) {
      console.error("A translation of a map failed:", error);
    }
  }
  return texts.map((text) =>
    hasWords(text) ? (known.get(text) ?? null) : text,
  );
}
