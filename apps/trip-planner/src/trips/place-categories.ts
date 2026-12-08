/** What a place to go is, as whoever adds it says. It sets its pin on a map. */
export const PLACE_CATEGORIES = [
  "food",
  "shopping",
  "mosque",
  "church",
  "temple",
  "museum",
  "nature",
  "sight",
  "other",
] as const;

export type PlaceCategory = (typeof PLACE_CATEGORIES)[number];
