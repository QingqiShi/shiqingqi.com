import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

/**
 * The file in the local database's folder that marks the database as a
 * scenario's. It holds the scenario's bars, so the scenario lasts as long as
 * the database does: deleting `.fund-db/` ends it.
 */
export const SCENARIO_MARKER = "scenario.json";

const day = z.iso.date();

const barSchema = z.object({
  date: day,
  time: z.iso.datetime(),
  open: z.number().positive(),
  high: z.number().positive(),
  low: z.number().positive(),
  close: z.number().positive(),
  volume: z.number().nonnegative(),
});

/** By symbol: the scenario's daily bars, which replace the source's from `from` on. */
export const scenarioPricesSchema = z.record(
  z.string().min(1),
  z.object({
    from: day,
    /** The source's close of the session before `from`. */
    anchorClose: z.number().positive(),
    bars: z.array(barSchema).min(1),
  }),
);

export type ScenarioPrices = z.infer<typeof scenarioPricesSchema>;

const quotePriceSchema = z
  .object({ price: z.number().positive(), time: z.iso.datetime() })
  .nullable();

/** By symbol: the latest prices that replace the source's quote. A dev check edits them to play a session's phases on the live pages. */
export const scenarioQuotesSchema = z.record(
  z.string().min(1),
  z.object({
    marketState: z.enum(["pre", "regular", "post", "closed"]).nullable(),
    pre: quotePriceSchema,
    regular: quotePriceSchema,
    post: quotePriceSchema,
  }),
);

export type ScenarioQuotes = z.infer<typeof scenarioQuotesSchema>;

const markerSchema = z.object({
  /** The scenario file the database was built from. */
  file: z.string().min(1),
  prices: scenarioPricesSchema,
  quotes: scenarioQuotesSchema.optional(),
});

export type ScenarioMarkerFile = z.infer<typeof markerSchema>;

/** The scenario of the local database in `localDbDir`, or null when it has none. */
export function readScenarioMarker(
  localDbDir: string,
): ScenarioMarkerFile | null {
  const file = path.join(localDbDir, SCENARIO_MARKER);
  if (!existsSync(file)) return null;
  return markerSchema.parse(JSON.parse(readFileSync(file, "utf8")));
}

export function writeScenarioMarker(
  localDbDir: string,
  marker: ScenarioMarkerFile,
): void {
  writeFileSync(
    path.join(localDbDir, SCENARIO_MARKER),
    JSON.stringify(markerSchema.parse(marker), null, 1),
  );
}
