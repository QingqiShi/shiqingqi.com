import { z } from "zod";

const tickersSchema = z.record(
  z.string(),
  z.looseObject({
    cik_str: z.number().int().positive(),
    ticker: z.string(),
    title: z.string(),
  }),
);

export interface SecCompany {
  ticker: string;
  cik: number;
  title: string;
}

/**
 * The companies of the SEC's ticker file, by ticker in capitals. When a
 * ticker is in the file more than once, the first row counts.
 */
export function parseSecTickers(body: string): Map<string, SecCompany> {
  const companies = new Map<string, SecCompany>();
  for (const row of Object.values(tickersSchema.parse(JSON.parse(body)))) {
    const ticker = row.ticker.toUpperCase();
    if (!companies.has(ticker)) {
      companies.set(ticker, { ticker, cik: row.cik_str, title: row.title });
    }
  }
  if (companies.size === 0) throw new Error("The ticker file has no company.");
  return companies;
}
