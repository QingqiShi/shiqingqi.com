import type { CaseRecord } from "../decisions/case-record.ts";
import type { CaseCondition } from "../decisions/decisions-schema.ts";
import type { ViewRecord } from "../decisions/load-current-views.ts";

export interface CaseSignalGroup {
  kind: "wrongIf" | "waitingFor" | "lookAgainIf";
  items: readonly CaseCondition[];
}

/** The signs that would show a view wrong, as conditions. */
export function viewConditions({
  signals,
}: Pick<ViewRecord, "signals">): CaseCondition[] {
  return signals.map(({ signal, checkBy }) => ({ condition: signal, checkBy }));
}

/** What would change the decision of a case: first the group that its decision turns on, then any that an earlier version carries. */
export function caseSignals(entry: CaseRecord): CaseSignalGroup[] {
  const waitingFor = entry.decision === "watch" ? entry.waitingFor : null;
  const lookAgainIf = entry.decision === "pass" ? entry.lookAgainIf : null;
  const groups: CaseSignalGroup[] = [
    { kind: "waitingFor", items: waitingFor ?? [] },
    {
      kind: "lookAgainIf",
      items: (lookAgainIf ?? []).map((condition) => ({
        condition,
        checkBy: null,
      })),
    },
    { kind: "wrongIf", items: entry.wrongIf ?? [] },
  ];
  return groups.filter(({ items }) => items.length > 0);
}
