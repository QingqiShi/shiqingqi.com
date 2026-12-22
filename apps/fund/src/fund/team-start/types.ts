/**
 * What the home page says about the user's latest start request. `at` is when
 * the user made the request (`pending`, `expired`) or when the Mac claimed
 * it (`claimed`, `stalled`).
 */
export type TeamStart =
  | { state: "none" }
  | { state: "pending" | "expired" | "claimed" | "stalled"; at: Date };
