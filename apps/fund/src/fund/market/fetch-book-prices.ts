import type { FundDb } from "#src/db/types.ts";
import { priceWindowStart } from "../ledger/price-window-start.ts";
import { bookSymbols } from "./book-symbols.ts";
import { ensurePrices, type EnsuredPrices } from "./ensure-prices.ts";
import type { MarketProvider } from "./types.ts";

/**
 * Fetches the prices the book reads and does not have yet: those of
 * `bookSymbols`, each from the start of the price window of the first date
 * the book needs it, which also holds the last close before that date.
 * Never call it inside a transaction.
 */
export async function fetchBookPrices(
  db: FundDb,
  {
    provider,
    now,
    firstMeeting,
    force = false,
  }: {
    provider: MarketProvider;
    now: Date;
    firstMeeting: string;
    force?: boolean;
  },
): Promise<EnsuredPrices> {
  const book = await bookSymbols(db, { firstMeeting });
  return ensurePrices(db, {
    provider,
    now,
    force,
    wants: book.map(({ symbol, since }) => ({
      symbol,
      from: priceWindowStart(since),
    })),
  });
}
