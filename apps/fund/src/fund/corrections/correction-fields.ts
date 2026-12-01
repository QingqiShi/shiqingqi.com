import { z } from "zod";
import type { DataCorrection } from "../types.ts";

export type CorrectionKind = DataCorrection["kind"];

export const BAR_FIELDS = [
  "open",
  "high",
  "low",
  "close",
  "adjClose",
  "volume",
] as const;
export type BarField = (typeof BAR_FIELDS)[number];

/** The fields a correction may set on a row of each kind. */
export const CORRECTION_FIELDS: Record<CorrectionKind, readonly string[]> = {
  bar: BAR_FIELDS,
  dividend: ["amount"],
  split: ["numerator", "denominator"],
};

/** A value as `data_corrections` stores it. */
export const jsonValueSchema = z.json();
export type JsonValue = z.infer<typeof jsonValueSchema>;

/** One corrected field of a row, as a reader shows it. */
export interface FieldCorrection {
  correctionId: string;
  field: string;
  /** The value before the correction; null when the source has no such row. */
  raw: JsonValue;
  corrected: JsonValue;
  basis: string;
  author: string;
  createdAt: Date;
}

export function isBarField(field: string): field is BarField {
  return BAR_FIELDS.some((name) => name === field);
}
