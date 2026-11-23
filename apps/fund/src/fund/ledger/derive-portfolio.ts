import type { Portfolio } from "../types.ts";
import {
  positionsOf,
  replayLedger,
  type ReplayInput,
} from "./replay-ledger.ts";

/** The fund at the end of `asOf`, from its fills, splits, spin-offs and cash entries alone. USD. */
export function derivePortfolio(input: ReplayInput): Portfolio {
  const { state } = replayLedger(input);
  return {
    asOf: input.asOf,
    cash: state.cash,
    realisedPnl: state.realisedPnl,
    dividends: state.dividends,
    dividendTaxWithheld: state.dividendTaxWithheld,
    fees: state.fees,
    positions: positionsOf(state, input.asOf),
  };
}
