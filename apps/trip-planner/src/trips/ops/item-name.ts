import type { Item } from "./op-schema.ts";

/** The words that name an item. */
export function itemName(item: Item): string {
  switch (item.type) {
    case "flight":
      return `${item.number} ${item.from.code} → ${item.to.code}`;
    case "checklist":
    case "roadSignGuide":
      return item.title;
    case "nav":
    case "placesMap":
      return item.label;
    case "tip":
      return item.text;
    case "restaurant":
    case "place":
    case "lodging":
      return item.name;
  }
}
