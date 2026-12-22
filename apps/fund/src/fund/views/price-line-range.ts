import { addTradingDays } from "../market/add-trading-days.ts";
import type { Fill, Lot } from "../types.ts";

/** A day that the line of a stock's price marks: the fund bought or sold on it, or it is the day of the price that the fund passed on the stock at. */
export interface PriceMark {
  date: string;
  kind: "buy" | "sell" | "pass";
}

/** Trading days before the fund's first buy, or before it passed. */
const LEAD_DAYS = 5;
/** Trading days that the line shows at least, so that it says something the day after a buy. */
const LEAST_DAYS = 15;
/** Trading days that the line shows of a stock that the fund neither holds nor passed on. */
const DAYS = 30;

function earlier(a: string, b: string): string {
  return a < b ? a : b;
}

/** From which date the line of a stock's price runs, and the days that it marks. `lots` are those that the fund holds, and `passedOn` is the date of the price that it passed at. */
export function priceLineRange({
  symbol,
  fills,
  lots,
  passedOn,
  today,
}: {
  symbol: string;
  fills: readonly Pick<Fill, "symbol" | "side" | "filledOn">[];
  lots: readonly Pick<Lot, "openedOn" | "spinOff">[];
  passedOn: string | null;
  today: string;
}): { from: string; marks: PriceMark[] } {
  const starts = [
    ...lots.map((lot) => lot.spinOff?.date ?? lot.openedOn),
    ...(passedOn === null ? [] : [passedOn]),
  ];
  const from =
    starts.length === 0
      ? addTradingDays(today, -DAYS)
      : earlier(
          addTradingDays(starts.reduce(earlier), -LEAD_DAYS),
          addTradingDays(today, -LEAST_DAYS),
        );
  const marks = new Map<string, PriceMark>();
  const mark = (date: string, kind: PriceMark["kind"]) =>
    marks.set(`${kind}:${date}`, { date, kind });
  for (const fill of fills) {
    if (fill.symbol === symbol && fill.filledOn >= from) {
      mark(fill.filledOn, fill.side);
    }
  }
  if (passedOn !== null) mark(passedOn, "pass");
  return { from, marks: [...marks.values()] };
}
