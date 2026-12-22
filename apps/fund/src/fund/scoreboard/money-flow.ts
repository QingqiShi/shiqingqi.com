import { roundCents } from "../ledger/round-cents.ts";
import { netOfExpenses } from "../team-expenses/net-of-expenses.ts";

/** What the split reads of the book besides its value, all from the fund's start on (`FundRecord`). USD. */
export interface MoneyFlowBook {
  startValue: number;
  /** The start value plus the deposits and less the withdrawals after it. */
  invested: number;
  /** After the withholding tax. */
  dividends: number;
  /** Commissions paid on every fill. */
  fees: number;
}

export interface MoneyStep {
  kind: "prices" | "dividends" | "commissions" | "team";
  /** Below zero when it took money from the fund. */
  amount: number;
  /** What the fund had made before this step, and after it. */
  from: number;
  to: number;
}

interface MoneyFlow {
  /** Money put in after the start; below zero when more was taken out. */
  added: number;
  /** The steps that are not zero, each from where the last one ended. The first starts at zero and the last ends at `made`. */
  steps: MoneyStep[];
  /** The net value less the money put in. */
  made: number;
  /** The fund's net value (`netOfExpenses`). */
  value: number;
}

/**
 * Splits what the fund has made since its start, to the cent. A lot's cost
 * holds the commission of its buy and a sale's proceeds are after its own, so
 * realised and unrealised profit are both after commissions. The price moves
 * here are the ones before them: what is left of the change in value once
 * the dividends and every commission are taken out.
 */
export function moneyFlow({
  startValue,
  invested,
  dividends,
  fees,
  nav,
  teamExpenses,
}: MoneyFlowBook & {
  /** Before the team's expenses are taken off. */
  nav: number;
  teamExpenses: number;
}): MoneyFlow {
  const value = netOfExpenses(nav, teamExpenses);
  const amounts = [
    ["prices", nav - invested - dividends + fees],
    ["dividends", dividends],
    ["commissions", -fees],
    ["team", value - nav],
  ] as const;
  const steps: MoneyStep[] = [];
  let made = 0;
  for (const [kind, exact] of amounts) {
    const amount = roundCents(exact);
    if (amount === 0) continue;
    const from = made;
    made = roundCents(from + amount);
    steps.push({ kind, amount, from, to: made });
  }
  return {
    added: roundCents(invested - startValue),
    steps,
    made: roundCents(value - invested),
    value,
  };
}
