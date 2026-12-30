import type { plannedStarts } from "./planned-starts-schema.ts";

/**
 * What the home page says about the user's latest start request. `at` is when
 * the user made the request (`pending`, `expired`) or when the Mac claimed
 * it (`claimed`, `stalled`).
 */
export type TeamStart =
  | { state: "none" }
  | { state: "pending" | "expired" | "claimed" | "stalled"; at: Date };

export type PlannedStart = Pick<
  typeof plannedStarts.$inferSelect,
  "id" | "startAt" | "reason"
>;

/**
 * Where a planned start stands on the Manager page until a team session
 * answers it. `due` is waiting for the Mac past its time; `stalled` was
 * claimed, but no team session began after that.
 */
export type ShownPlannedStart = PlannedStart &
  (
    | { state: "planned" | "due" | "missed" }
    | { state: "claimed" | "stalled"; claimedAt: Date }
  );
