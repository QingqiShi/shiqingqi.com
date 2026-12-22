import type { CaseCondition } from "./decisions-schema.ts";

/**
 * The condition to look at first: the one with the soonest date from `today`
 * on, else the one whose date passed last, else the first one without a date.
 */
export function nextCheck(
  items: readonly CaseCondition[],
  today: string,
): CaseCondition | null {
  const dated = items
    .flatMap(({ condition, checkBy }) =>
      checkBy === null ? [] : [{ condition, checkBy }],
    )
    .sort((a, b) => a.checkBy.localeCompare(b.checkBy));
  return (
    dated.find(({ checkBy }) => checkBy >= today) ??
    dated.at(-1) ??
    items.at(0) ??
    null
  );
}
