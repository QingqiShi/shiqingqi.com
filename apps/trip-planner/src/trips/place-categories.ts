/** The kind of a place, as the person who adds it chooses. It sets the place's pin on a map. */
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
