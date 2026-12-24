import { and, eq, gte } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { investmentCases } from "../decisions/decisions-schema.ts";
import { addDays } from "../ledger/add-days.ts";
import { loadPriceSplits } from "../ledger/load-price-splits.ts";
import { getCloses } from "../market/get-closes.ts";
import { splitRatio } from "../orders/order-units.ts";
import {
  CONFIDENT,
  purchaseLimit,
  type PurchaseLimit,
} from "./purchase-limit.ts";

/**
 * The purchase limit for one stock, from how the confident cases to own a
 * stock turned out at the market. Every version counts, also one that a
 * later version replaced, once the stock has a final close on or after its
 * upside date. It is a hit when the last close on or before the upside
 * date, in the share units of the day the case was written, is at or above
 * the upside price. The portfolio manager's own scores do not count. It
 * reads only the database, one query at a time, so a transaction can call
 * it.
 */
export async function loadPurchaseLimit(
  db: FundDb,
  { today }: { today: string },
): Promise<PurchaseLimit> {
  const rows = await db
    .select({
      symbol: investmentCases.symbol,
      priceDate: investmentCases.priceDate,
      upsidePrice: investmentCases.upsidePrice,
      upsideBy: investmentCases.upsideBy,
    })
    .from(investmentCases)
    .where(
      and(
        eq(investmentCases.decision, "own"),
        gte(investmentCases.confidence, CONFIDENT),
      ),
    );
  const versions = rows.flatMap(
    ({ symbol, priceDate, upsidePrice, upsideBy }) =>
      upsidePrice === null || upsideBy === null
        ? []
        : [{ symbol, priceDate, upsidePrice, upsideBy }],
  );
  if (versions.length === 0) return purchaseLimit({ judged: 0, hits: 0 });
  const symbols = [...new Set(versions.map((version) => version.symbol))];
  const latest = await getCloses(db, symbols, {
    before: addDays(today, 1),
    tradingDays: 1,
  });
  const due = versions.filter((version) => {
    const close = latest.get(version.symbol)?.at(-1);
    return close !== undefined && version.upsideBy <= close.date;
  });
  const splits = await loadPriceSplits(db, symbols);
  let judged = 0;
  let hits = 0;
  for (const upsideBy of new Set(due.map((version) => version.upsideBy))) {
    const onDate = due.filter((version) => version.upsideBy === upsideBy);
    const closes = await getCloses(
      db,
      [...new Set(onDate.map((version) => version.symbol))],
      { before: addDays(upsideBy, 1), tradingDays: 1 },
    );
    for (const version of onDate) {
      const close = closes.get(version.symbol)?.at(-1);
      if (close === undefined) continue;
      judged += 1;
      const inUnitsWritten =
        close.close *
        splitRatio(splits, version.symbol, version.priceDate, close.date);
      if (inUnitsWritten >= version.upsidePrice) hits += 1;
    }
  }
  return purchaseLimit({ judged, hits });
}
