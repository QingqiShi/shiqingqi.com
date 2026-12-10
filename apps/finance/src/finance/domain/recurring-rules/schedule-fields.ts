/** The Recurring rule fields that decide when it occurs. Changing one of them recomputes the next occurrence. */
export const SCHEDULE_FIELDS = [
  "unit",
  "interval",
  "dayOfMonth",
  "weekday",
  "monthOfYear",
  "nonBusinessDay",
  "startsOn",
] as const;
