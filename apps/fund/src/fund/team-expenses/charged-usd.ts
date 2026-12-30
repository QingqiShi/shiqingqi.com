/** The share of the models' list price that the fund pays. */
const CHARGED_SHARE = 0.1;

/** What the fund is charged for model usage that costs `listPriceUsd` at list price. */
export function chargedUsd(listPriceUsd: number): number {
  return listPriceUsd * CHARGED_SHARE;
}
