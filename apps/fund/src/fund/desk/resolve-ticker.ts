import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { instruments } from "../fund-schema.ts";
import type { MarketProvider } from "../market/types.ts";
import { DeskError } from "./desk-error.ts";
import { deskText, notAStock, unknownTicker } from "./desk-text.ts";

export interface ResolvedTicker {
  symbol: string;
  name: string;
}

/** Finds the company that a ticker names: the fund's instrument when it has one, otherwise the market data source's profile. It throws a denial when the ticker is not a stock or is unknown. */
export async function resolveTicker(
  db: FundDb,
  provider: MarketProvider,
  symbol: string,
): Promise<ResolvedTicker> {
  const known = (
    await db.select().from(instruments).where(eq(instruments.symbol, symbol))
  ).at(0);
  if (known) {
    if (known.kind !== "stock") {
      throw new DeskError(400, notAStock(symbol));
    }
    return { symbol, name: known.name };
  }
  const profile = await provider.profile(symbol).catch(() => {
    throw new DeskError(
      502,
      deskText(({ say }) =>
        say(
          "The market data source did not answer. Try again in a moment.",
          "数据源暂时没有回应，请稍后再试。",
        ),
      ),
    );
  });
  if (profile === null) {
    throw new DeskError(404, unknownTicker(symbol));
  }
  return { symbol, name: profile.name };
}
