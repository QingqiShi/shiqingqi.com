"use client";

import * as stylex from "@stylexjs/stylex";
import { pointer } from "@tuja/ui/breakpoints.stylex";
import { gray } from "@tuja/ui/palette/gray.stylex";
import { a11y } from "@tuja/ui/primitives/a11y.stylex";
import { corner } from "@tuja/ui/primitives/corner.stylex";
import { buttonReset } from "@tuja/ui/primitives/reset.stylex";
import { border, controlSize, font, shadow } from "@tuja/ui/tokens.stylex";
import { TripText } from "#src/reader/trip-text.tsx";
import { CategoryIcon } from "./category-icon.tsx";
import type { PlaceCategory } from "./place-category.ts";

/**
 * A place on the map as a round chip with its emoji, which a tap selects. A
 * pin of the day is a white chip; a pin of another day is a smaller one with
 * its colours faded.
 *
 * The chip is white in both themes because it stands on Google's map, not on
 * the page, and the emoji's colours carry it on the light and the dark map
 * alike. `selected.marked` is not used: its tint would cover the chip. The
 * selection is a dark ring with a white edge, which reads on both maps, and
 * a larger chip.
 */
export function MapPinButton({
  name,
  category,
  isToday,
  isSelected,
  onPress,
}: {
  name: string;
  category: PlaceCategory;
  isToday: boolean;
  isSelected: boolean;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={isSelected}
      onClick={onPress}
      css={[
        buttonReset.base,
        corner.radius_round,
        styles.pin,
        isToday ? styles.today : styles.otherDay,
      ]}
    >
      <CategoryIcon category={category} />
      <span css={a11y.srOnly}>
        <TripText>{name}</TripText>
      </span>
    </button>
  );
}

const PRESSED = ":is([aria-pressed=true])";
const FADED = "saturate(0.4) opacity(0.9)";
const SELECTED_RING = `0 0 0 ${border.size_2} ${gray._5}, 0 0 0 calc(${border.size_2} * 2) ${gray._100}`;

const styles = stylex.create({
  pin: {
    position: "absolute",
    insetBlockStart: 0,
    insetInlineStart: 0,
    translate: "-50% -50%",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    lineHeight: font.lineHeight_0,
    backgroundColor: gray._100,
    borderStyle: "solid",
    borderWidth: border.size_1,
    borderColor: gray._80,
    scale: { default: 1, [PRESSED]: 1.25 },
  },
  today: {
    inlineSize: "2rem",
    blockSize: "2rem",
    fontSize: controlSize._5,
    boxShadow: {
      default: shadow._2,
      [PRESSED]: `${SELECTED_RING}, ${shadow._2}`,
    },
  },
  otherDay: {
    inlineSize: "1.375rem",
    blockSize: "1.375rem",
    fontSize: controlSize._3,
    borderColor: gray._60,
    filter: {
      default: FADED,
      [PRESSED]: "none",
      [pointer.canHover]: {
        default: FADED,
        ":hover": "none",
        [PRESSED]: "none",
      },
    },
    boxShadow: {
      default: shadow._1,
      [PRESSED]: `${SELECTED_RING}, ${shadow._1}`,
    },
  },
});
