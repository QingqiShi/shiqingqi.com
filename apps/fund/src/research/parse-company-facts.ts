import { z } from "zod";

const pointSchema = z.looseObject({
  start: z.string().optional(),
  end: z.string(),
  val: z.unknown(),
  accn: z.string().optional(),
  fy: z.unknown(),
  fp: z.unknown(),
  form: z.string().optional(),
  filed: z.string(),
  frame: z.string().optional(),
});

const factsSchema = z.object({
  cik: z.union([z.number(), z.string()]),
  entityName: z.string().optional(),
  facts: z
    .record(
      z.string(),
      z.record(
        z.string(),
        z.looseObject({
          label: z.string().nullable().optional(),
          description: z.string().nullable().optional(),
          units: z.record(z.string(), z.array(pointSchema)),
        }),
      ),
    )
    .default({}),
});

export interface FactPoint {
  /** Null for a value at one date, such as a balance. */
  start: string | null;
  end: string;
  val: unknown;
  fy: unknown;
  fp: unknown;
  form: string | null;
  filed: string;
  accn: string | null;
  /** The calendar period the SEC assigns this value to; null on a repeat of it. */
  frame: string | null;
}

export interface FactConcept {
  taxonomy: string;
  concept: string;
  label: string | null;
  description: string | null;
  /** By unit, such as `USD` or `USD/shares`, in the SEC's order. */
  units: Record<string, FactPoint[]>;
}

export interface CompanyFacts {
  entityName: string | null;
  concepts: FactConcept[];
}

/** Every concept of the SEC's company facts answer, with its points as the SEC gives them. Throws when the answer does not have that shape. */
export function parseCompanyFacts(body: string): CompanyFacts {
  const parsed = factsSchema.parse(JSON.parse(body));
  return {
    entityName: parsed.entityName ?? null,
    concepts: Object.entries(parsed.facts).flatMap(([taxonomy, concepts]) =>
      Object.entries(concepts).map(
        ([concept, { label, description, units }]): FactConcept => ({
          taxonomy,
          concept,
          label: label ?? null,
          description: description ?? null,
          units: Object.fromEntries(
            Object.entries(units).map(([unit, points]) => [
              unit,
              points.map((point) => ({
                start: point.start ?? null,
                end: point.end,
                val: point.val,
                fy: point.fy ?? null,
                fp: point.fp ?? null,
                form: point.form ?? null,
                filed: point.filed,
                accn: point.accn ?? null,
                frame: point.frame ?? null,
              })),
            ]),
          ),
        }),
      ),
    ),
  };
}
