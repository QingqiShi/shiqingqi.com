import { z } from "zod";
import { instantAsGiven } from "./instant-as-given.ts";

const looseList = z.array(z.looseObject({})).default([]);

const earningsSchema = z.object({
  earnings: z
    .looseObject({
      earningsChart: z
        .looseObject({ quarterly: looseList, earningsDate: z.unknown() })
        .optional(),
    })
    .optional(),
  earningsHistory: z.looseObject({ history: looseList }).optional(),
});

export interface EarningsQuarter {
  fiscalQuarter: unknown;
  calendarQuarter: unknown;
  periodEndDate: unknown;
  reportedDate: unknown;
  actual: unknown;
  estimate: unknown;
  difference: unknown;
  surprisePct: unknown;
}

export interface EarningsHistoryRow {
  quarter: unknown;
  epsActual: unknown;
  epsEstimate: unknown;
  epsDifference: unknown;
  surprisePercent: unknown;
  currency: unknown;
}

export interface EarningsAnswer {
  quarterly: EarningsQuarter[];
  currentQuarterEstimate: unknown;
  currentFiscalQuarter: unknown;
  earningsDate: unknown[];
  isEarningsDateEstimate: unknown;
  history: EarningsHistoryRow[];
}

/**
 * The two earnings lists of a stored answer, each with the provider's own
 * values, oldest first as the provider gives them. They are not merged. A
 * value the provider left out is null.
 */
export function parseEarnings(body: string): EarningsAnswer {
  const { earnings, earningsHistory } = earningsSchema.parse(JSON.parse(body));
  const chart = earnings?.earningsChart;
  const dates = chart?.earningsDate;
  return {
    quarterly: (chart?.quarterly ?? []).map((quarter) => ({
      fiscalQuarter: quarter.fiscalQuarter ?? null,
      calendarQuarter: quarter.calendarQuarter ?? null,
      periodEndDate: instantAsGiven(quarter.periodEndDate),
      reportedDate: instantAsGiven(quarter.reportedDate),
      actual: quarter.actual ?? null,
      estimate: quarter.estimate ?? null,
      difference: quarter.difference ?? null,
      surprisePct: quarter.surprisePct ?? null,
    })),
    currentQuarterEstimate: chart?.currentQuarterEstimate ?? null,
    currentFiscalQuarter: chart?.currentFiscalQuarter ?? null,
    earningsDate: Array.isArray(dates) ? dates.map(instantAsGiven) : [],
    isEarningsDateEstimate: chart?.isEarningsDateEstimate ?? null,
    history: (earningsHistory?.history ?? []).map((row) => ({
      quarter: instantAsGiven(row.quarter),
      epsActual: row.epsActual ?? null,
      epsEstimate: row.epsEstimate ?? null,
      epsDifference: row.epsDifference ?? null,
      surprisePercent: row.surprisePercent ?? null,
      currency: row.currency ?? null,
    })),
  };
}
