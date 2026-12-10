import { toEpochDay } from "../dates/to-epoch-day.ts";
import { currencyExponent } from "../money/currency-exponent.ts";
import { upperBound } from "../upper-bound.ts";
import { rateToBaseOf, type FxRateInput } from "./rate-to-base-of.ts";

export interface FxIndex {
  readonly baseCurrency: string;
  /** Units of the base currency one unit of `currency` is worth on `epochDay`. */
  rateToBase: (currency: string, epochDay: number) => number;
  /** `amountMinor` of `currency` in minor units of the base currency, not rounded. */
  toBase: (amountMinor: number, currency: string, epochDay: number) => number;
}

interface RateSeries {
  days: Int32Array;
  rates: Float64Array;
  minorFactor: number;
}

function buildSeries(
  points: { day: number; rate: number }[],
  currency: string,
  baseCurrency: string,
): RateSeries {
  points.sort((a, b) => a.day - b.day);
  const days: number[] = [];
  const rates: number[] = [];
  for (const point of points) {
    if (days.at(-1) === point.day) {
      rates[rates.length - 1] = point.rate;
    } else {
      days.push(point.day);
      rates.push(point.rate);
    }
  }
  return {
    days: Int32Array.from(days),
    rates: Float64Array.from(rates),
    minorFactor: minorFactorOf(currency, baseCurrency),
  };
}

/** The factor that converts minor units of `currency` to minor units of `baseCurrency` when one major unit is worth one major unit. */
function minorFactorOf(currency: string, baseCurrency: string) {
  return 10 ** (currencyExponent(baseCurrency) - currencyExponent(currency));
}

/**
 * Indexes the rates that convert to `baseCurrency`. A row in either
 * orientation is used (`X/base` as given, `base/X` inverted); rows between
 * two other currencies are ignored. The rate for a day is the latest one on
 * or before it.
 */
export function createFxIndex(
  rows: readonly FxRateInput[],
  baseCurrency: string,
): FxIndex {
  const points = new Map<string, { day: number; rate: number }[]>();
  for (const row of rows) {
    const toBase = rateToBaseOf(row, baseCurrency);
    if (!toBase) continue;
    const { currency, rate } = toBase;
    const list = points.get(currency) ?? [];
    list.push({ day: toEpochDay(row.on), rate });
    points.set(currency, list);
  }

  const series = new Map<string, RateSeries>();
  for (const [currency, list] of points) {
    series.set(currency, buildSeries(list, currency, baseCurrency));
  }

  function lookup(currency: string, epochDay: number) {
    const found = series.get(currency);
    // Matches the MoneyThings app: when no rate is on or before the day, use
    // the earliest rate; when there is no rate at all, treat one unit as one
    // unit of the base currency.
    if (!found) {
      return { rate: 1, minorFactor: minorFactorOf(currency, baseCurrency) };
    }
    const { days, rates, minorFactor } = found;
    const low = upperBound(days, epochDay);
    return { rate: rates[Math.max(low - 1, 0)], minorFactor };
  }

  return {
    baseCurrency,
    rateToBase(currency, epochDay) {
      return currency === baseCurrency ? 1 : lookup(currency, epochDay).rate;
    },
    toBase(amountMinor, currency, epochDay) {
      if (currency === baseCurrency || amountMinor === 0) return amountMinor;
      const { rate, minorFactor } = lookup(currency, epochDay);
      return amountMinor * rate * minorFactor;
    },
  };
}
