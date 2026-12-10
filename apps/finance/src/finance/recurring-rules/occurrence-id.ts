import { nameBasedUuid } from "../ids/name-based-uuid.ts";

// The `rule:` prefix is not renamed: every stored occurrence id derives from it.

/** The id of a Recurring rule's Transaction on a day; the same occurrence always gets the same id. */
export function occurrenceId(recurringRuleId: string, day: string) {
  return nameBasedUuid(`rule:${recurringRuleId}:${day}`);
}

/** The id of the Entry at `position` of a Recurring rule's Transaction on a day. */
export function occurrenceEntryId(
  recurringRuleId: string,
  day: string,
  position: number,
) {
  return nameBasedUuid(`rule:${recurringRuleId}:${day}:${String(position)}`);
}
