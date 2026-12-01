import { z } from "zod";

const FIELDS = [
  "effectiveDate",
  "percentRate",
  "targetRateFrom",
  "targetRateTo",
  "percentPercentile1",
  "percentPercentile25",
  "percentPercentile75",
  "percentPercentile99",
  "volumeInBillions",
  "revisionIndicator",
] as const;

const effrSchema = z.object({
  refRates: z.array(z.looseObject({ effectiveDate: z.string() })),
});

export type EffrRow = Record<string, unknown>;

/**
 * The rows of an answer of the New York Fed's reference rates for the
 * effective federal funds rate, newest first as the source gives them. A
 * field the source left out is null.
 */
export function parseEffr(body: string): EffrRow[] {
  return effrSchema
    .parse(JSON.parse(body))
    .refRates.map((rate): EffrRow =>
      Object.fromEntries(FIELDS.map((field) => [field, rate[field] ?? null])),
    );
}
