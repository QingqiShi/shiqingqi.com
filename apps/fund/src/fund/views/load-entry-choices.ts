import "server-only";
import type { FundDb } from "#src/db/types.ts";
import { instrumentOf } from "../ledger/instrument-of.ts";
import { loadWaitingDividends } from "../ledger/load-waiting-dividends.ts";
import type { DataDividend } from "../ui/dividend-form.tsx";
import type { DataSplit } from "../ui/own-split-form.tsx";
import type { FundState } from "./load-fund-state.ts";

/** What the forms for a dividend, a split and a spin-off offer, and what they compare an entry with. */
export interface EntryChoices {
  /** Every stock the fund holds. */
  held: { symbol: string; name: string }[];
  /** Every stock the fund has held. */
  everHeld: { symbol: string; name: string }[];
  /** The dividends in the data that the user has not recorded yet. */
  waitingDividends: DataDividend[];
  /** The splits in the data that the user has not confirmed. */
  unconfirmedSplits: DataSplit[];
}

export async function loadEntryChoices(
  db: FundDb,
  state: FundState,
): Promise<EntryChoices> {
  const instrumentFor = instrumentOf(state.instruments);
  const named = (symbol: string) => ({
    symbol,
    name: instrumentFor(symbol).name,
  });
  const waiting = await loadWaitingDividends(db, { asOf: state.today });
  return {
    held: state.portfolio.positions.map(({ symbol }) => named(symbol)),
    everHeld: [
      ...new Set([
        ...state.fills.map((fill) => fill.symbol),
        ...state.spinOffs.map((spinOff) => spinOff.newSymbol),
      ]),
    ]
      .sort()
      .map(named),
    waitingDividends: waiting.map(({ symbol, exDate, shares, gross }) => ({
      symbol,
      exDate,
      shares,
      gross,
    })),
    unconfirmedSplits: state.unconfirmedSplits.map(
      ({ symbol, date, numerator, denominator }) => ({
        symbol,
        date,
        numerator,
        denominator,
      }),
    ),
  };
}
