import type { CurrentCaseView } from "../views/load-cases-page.ts";
import { formatPercent } from "./format-percent.ts";

/**
 * What a row of an own or watch case says about the fund's weight in the
 * stock beside the latest ideal portfolio's, as the row prints them. A
 * target and a weight that print the same are one figure.
 */
export type WeightAgainstTarget =
  | { kind: "weight"; weight: string }
  | { kind: "notInIdeal"; weight: string }
  | { kind: "reached"; target: string }
  | { kind: "toTarget"; target: string; weight: string };

export function weightAgainstTarget(
  entry: Pick<CurrentCaseView, "decision" | "weightPct" | "targetPct">,
  hasIdeal: boolean,
): WeightAgainstTarget {
  const weight = formatPercent(entry.weightPct);
  if (entry.targetPct === null) {
    return hasIdeal && entry.decision === "own"
      ? { kind: "notInIdeal", weight }
      : { kind: "weight", weight };
  }
  const target = formatPercent(entry.targetPct);
  return target === weight
    ? { kind: "reached", target }
    : { kind: "toTarget", target, weight };
}
