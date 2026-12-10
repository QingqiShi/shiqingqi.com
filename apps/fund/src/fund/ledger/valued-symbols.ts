import { BENCHMARK_SYMBOL } from "../trading-terms.ts";
import type { StoredLedger } from "./load-ledger.ts";

/** The symbols whose stored closes the fund is valued from: every stock it has held, and the benchmark. */
export function valuedSymbols(ledger: Pick<StoredLedger, "heldSymbols">) {
  return [...ledger.heldSymbols, BENCHMARK_SYMBOL];
}
