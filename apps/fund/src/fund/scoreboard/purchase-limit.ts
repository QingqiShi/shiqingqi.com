/** The confidence from which a case version to own a stock counts toward the record. */
export const CONFIDENT = 0.6;

/** The record starts from 20 imagined outcomes, 12 of them right: a hit rate of 60%. */
const IMAGINED_OUTCOMES = 20;
const IMAGINED_HITS = 12;

const FLOOR_PCT = 20;
const CEILING_PCT = 60;

export interface PurchaseLimit {
  /** The most of the net value that one purchase may put into one stock, in whole percent. */
  limitPct: number;
  /** The hit rate that the limit uses, to three decimals: the record of confident cases, pulled toward 60%. */
  hitRate: number;
  /** Versions of cases to own a stock, written with a confidence of 0.6 or more, whose upside date has passed. */
  judged: number;
  /** How many of `judged` closed at or above the upside price on the upside date. */
  hits: number;
}

/**
 * The limit on one stock at purchase: half the Kelly fraction of a bet that
 * gains 100% when the case is right and loses 50% when it is wrong, at the
 * hit rate of the confident cases, kept between 20% and 60% and rounded
 * down to a whole percent. With no record the hit rate is 60% and the limit
 * is 40%.
 */
export function purchaseLimit({
  judged,
  hits,
}: {
  judged: number;
  hits: number;
}): PurchaseLimit {
  const allHits = hits + IMAGINED_HITS;
  const outcomes = judged + IMAGINED_OUTCOMES;
  // With p = allHits / outcomes, half of p / 0.5 − (1 − p) / 1 is (3p − 1) / 2.
  // Integer arithmetic keeps 40% from flooring to 39%.
  const halfKellyPct = Math.floor((50 * (3 * allHits - outcomes)) / outcomes);
  return {
    limitPct: Math.min(CEILING_PCT, Math.max(FLOOR_PCT, halfKellyPct)),
    hitRate: Math.round((allHits / outcomes) * 1000) / 1000,
    judged,
    hits,
  };
}
