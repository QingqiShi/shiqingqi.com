import { z } from "zod";

const quotesSchema = z.array(z.looseObject({ symbol: z.string() }));

/** By symbol: each quote of a stored quotes answer, with the provider's own field names and values. */
export function parseQuotes(
  body: string,
): Map<string, Record<string, unknown>> {
  return new Map(
    quotesSchema.parse(JSON.parse(body)).map((quote) => [quote.symbol, quote]),
  );
}
