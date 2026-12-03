export const PLACE_CATEGORIES = [
  "food",
  "shopping",
  "mosque",
  "church",
  "temple",
  "museum",
  "nature",
  "sight",
  "hotel",
  "other",
] as const;

export type PlaceCategory = (typeof PLACE_CATEGORIES)[number];

type TypedCategory = Exclude<PlaceCategory, "hotel" | "other">;

const TYPES: Record<TypedCategory, ReadonlySet<string>> = {
  mosque: new Set(["mosque"]),
  church: new Set(["church"]),
  temple: new Set([
    "place_of_worship",
    "buddhist_temple",
    "hindu_temple",
    "synagogue",
    "shinto_shrine",
  ]),
  museum: new Set([
    "museum",
    "art_museum",
    "history_museum",
    "art_gallery",
    "cultural_center",
  ]),
  nature: new Set([
    "park",
    "city_park",
    "national_park",
    "state_park",
    "nature_preserve",
    "garden",
    "botanical_garden",
    "hiking_area",
    "beach",
    "mountain_peak",
    "natural_feature",
    "wildlife_park",
  ]),
  food: new Set([
    "food",
    "restaurant",
    "cafe",
    "coffee_shop",
    "bar",
    "pub",
    "bakery",
    "food_court",
    "meal_takeaway",
    "tea_house",
    "dessert_shop",
    "ice_cream_shop",
  ]),
  shopping: new Set([
    "shopping_mall",
    "department_store",
    "market",
    "flea_market",
    "store",
    "supermarket",
  ]),
  sight: new Set([
    "tourist_attraction",
    "historical_landmark",
    "historical_place",
    "cultural_landmark",
    "monument",
    "castle",
    "palace",
    "plaza",
    "observation_deck",
    "amusement_park",
    "zoo",
    "aquarium",
  ]),
};

const PRIORITY: TypedCategory[] = [
  "mosque",
  "church",
  "temple",
  "museum",
  "nature",
  "food",
  "shopping",
  "sight",
];

const LODGING_TYPES = new Set(["lodging", "hotel", "hostel", "resort_hotel"]);

function categoryOfType(type: string): TypedCategory | undefined {
  if (type.endsWith("_restaurant") || type.endsWith("_bar")) return "food";
  if (type.endsWith("_store") || type.endsWith("_shop")) {
    return TYPES.food.has(type) ? "food" : "shopping";
  }
  return PRIORITY.find((category) => TYPES[category].has(type));
}

/**
 * What a place on a map is, from Google's types. Its main type decides when
 * it names a category. Otherwise the most telling of its types does, so a
 * temple that is also an attraction is a temple. A main type that says only
 * "place of worship" gives way to a mosque or church among the types. A
 * place whose main type is a hotel, such as a mansion that rents rooms, is
 * left generic: the trip's own bed is the only one shown as a bed.
 */
export function placeCategory(
  primaryType: string | null,
  types: readonly string[],
): PlaceCategory {
  if (primaryType && LODGING_TYPES.has(primaryType)) return "other";
  const all = new Set(types.map(categoryOfType));
  const main = primaryType ? categoryOfType(primaryType) : undefined;
  if (main === "temple" && (all.has("mosque") || all.has("church"))) {
    return all.has("mosque") ? "mosque" : "church";
  }
  if (main) return main;
  return PRIORITY.find((category) => all.has(category)) ?? "other";
}
