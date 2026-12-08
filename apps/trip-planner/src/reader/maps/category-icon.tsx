import type { PinCategory } from "./trip-pin-sources.ts";

// 🍽️ and 🍲 are white plates and bowls, which are lost on the white chip.
const EMOJI = {
  food: "🥘",
  shopping: "🛍️",
  mosque: "🕌",
  church: "⛪",
  temple: "🛕",
  museum: "🏛️",
  nature: "🌳",
  sight: "📸",
  hotel: "🏨",
  other: "📍",
} satisfies Record<PinCategory, string>;

/** The emoji of a kind of place, sized by its parent. It is decoration. */
export function CategoryIcon({ category }: { category: PinCategory }) {
  return <span aria-hidden>{EMOJI[category]}</span>;
}
